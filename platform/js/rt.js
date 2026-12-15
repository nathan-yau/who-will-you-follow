/* Shared warm-up link for both games. API paths are relative to the page’s scoped WWYF client.
   The Ably SDK is fetched from its CDN only when the server says realtime is wanted; the API key never
   reaches the browser: /rt-token returns a signed TokenRequest (phone: publish-only as its player id,
   TV: subscribe-only on input. Optional score updates use a separate channel).
   WWYF_RT.connect({ tv, onMessage(clientId, data), onState(state, reason) }) -> { publish(data), close() }
     state 'ready' = connected + channel attached; 'down' = give up (reason: sdk | token | connect | drop | quota).
   After 'down' the caller falls back to polling and may try again later with a fresh connect(). */
(function () {
  'use strict';
  var SDK = 'https://cdn.ably.com/lib/ably.min-2.js';
  var CONNECT_MS = 8000, DROP_MS = 4000;
  var loading = null;

  function loadSdk() {
    if (window.Ably && window.Ably.Realtime) return Promise.resolve(window.Ably);
    if (loading) return loading;
    loading = new Promise(function (res, rej) {
      var el = document.createElement('script');
      el.src = SDK; el.async = true;
      el.onload = function () { if (window.Ably && window.Ably.Realtime) res(window.Ably); else { loading = null; rej(new Error('sdk')); } };
      el.onerror = function () { loading = null; el.remove(); rej(new Error('sdk')); };
      document.head.appendChild(el);
    });
    return loading;
  }
  function token(tv) {
    var admin = tv && window.GameGroup && GameGroup.adminToken();
    var path = '/rt-token' + (tv ? '?as=tv' + (admin ? '&battle=1' : '') : '?battle=1');
    var headers = tv ? (admin ? { 'X-Admin-Token': admin } : {}) : WWYF.playerHeaders();
    return WWYF.request('GET', path, null, headers).catch(function (e) {
      if (admin && e.status === 401) return WWYF.request('GET', '/rt-token?as=tv');
      throw e;
    });
  }
  // Ably quota / rate limits: HTTP 429 or error codes 429xx (and account-limit messages)
  function isQuota(e) {
    if (!e) return false;
    var c = +e.code || 0, st = +(e.statusCode || e.status) || 0;
    return st === 429 || (c >= 42900 && c < 43000) || /limit|quota|exceeded/i.test(e.message || '');
  }
  function isToken(e) {
    var c = e && +e.code || 0, status = e && (e.statusCode || e.status);
    return status === 401 || status === 403 || (c >= 40100 && c < 40200) || (c >= 40300 && c < 40400);
  }

  // Input and results can fail independently. Keep input live while repairing
  // the return path, including an Ably FAILED channel on a healthy connection.
  function resultLink(client, name, opt) {
    var channel, listener, timer = 0, delay = 500, busy = false, closed = false, renew = false;
    function retry(e) {
      if (closed) return;
      if (isToken(e) || (channel && channel.state === 'failed')) renew = true;
      if (timer) return;
      timer = setTimeout(function () { timer = 0; recover(); }, isQuota(e) ? 120000 : delay);
      delay = Math.min(delay * 2, 15000);
    }
    function unlisten() {
      var previous = listener;
      listener = null;
      if (previous && channel.unsubscribe) channel.unsubscribe('battle', previous);
    }
    async function recover() {
      if (closed || busy || timer || client.connection.state !== 'connected' || document.hidden) return;
      busy = true;
      try {
        if (!channel) {
          channel = client.channels.get(name, { modes: [opt.tv ? 'PUBLISH' : 'SUBSCRIBE'] });
          if (channel.on) ['failed', 'suspended', 'detached'].forEach(function (state) {
            channel.on(state, function (change) { retry(change && change.reason); });
          });
        }
        if (renew && client.auth && client.auth.authorize) {
          // Ask our normal authCallback for a fresh grant. Never request
          // additional capabilities or reuse the original signed nonce.
          await client.auth.authorize();
          if (closed || client.connection.state !== 'connected') return;
          renew = false;
        }
        if (opt.tv) {
          // Publish is normally attach-free. Only repair an explicit failure.
          if (channel.state === 'failed') await channel.attach();
        } else if (!listener) {
          var receive = listener = function (message) {
            if (!closed && listener === receive && message && message.data) opt.onBattle(message.data);
          };
          await channel.subscribe('battle', receive);
        } else if (channel.state !== 'attached') {
          await channel.attach();
        }
        delay = 500;
      } catch (error) {
        // subscribe() can register a local callback before its attach rejects.
        unlisten();
        retry(error);
      } finally { busy = false; }
    }
    if (document.addEventListener) document.addEventListener('visibilitychange', recover);
    return {
      recover: recover,
      publish: async function (data) {
        if (!opt.tv || !channel || closed || timer || busy) return;
        try { await channel.publish('battle', data); }
        catch (error) {
          // Frames are ephemeral. Recover for the next one, never replay old positions.
          if (isQuota(error) || isToken(error) || channel.state === 'failed') retry(error);
          throw error;
        }
      },
      close: function () {
        closed = true; clearTimeout(timer);
        if (document.removeEventListener) document.removeEventListener('visibilitychange', recover);
        unlisten();
      }
    };
  }

  function connect(opt) {
    var dead = false, realtime = null, channel = null, results = null, ready = false, everReady = false, dropT = 0, connT = 0;
    function close() {
      if (dead) return;
      dead = true; ready = false;
      clearTimeout(dropT); clearTimeout(connT);
      if (results) results.close();
      try { if (realtime) realtime.close(); } catch (e) {}
    }
    function down(reason) {
      if (dead) return;
      close();
      opt.onState('down', reason);
    }
    function why(e, fallback) { return isQuota(e) ? 'quota' : isToken(e) ? 'token' : fallback; }
    connT = setTimeout(function () { if (!ready) down('connect'); }, CONNECT_MS);
    loadSdk().then(function (Ably) {
      if (dead) return;
      return token(opt.tv).then(function (first) {
        if (dead) return;
        var name = first.channel, scores = first.results, clientId = first.tokenRequest.clientId;
        realtime = new Ably.Realtime({
          // the first TokenRequest is already in hand; later renewals ask the server again
          authCallback: function (params, cb) {
            if (dead) return cb('closed', null);
            if (first) { var t = first.tokenRequest; first = null; cb(null, t); return; }
            token(opt.tv).then(function (r) {
              if (dead) return cb('closed', null);
              if (r.channel !== name || r.results !== scores || r.tokenRequest.clientId !== clientId) {
                cb('changed', null); down('token'); return;
              }
              cb(null, r.tokenRequest);
            }, function (e) {
              cb('token', null);
              // A transient result-channel reauthorization must not tear
              // down a still-valid input connection. Revocation is final.
              if (e && [401, 403, 404, 409].includes(e.status)) down('token');
            });
          },
          echoMessages: false, autoConnect: true, closeOnUnload: true
        });
        realtime.connection.on(function (ch) {
          if (dead) return;
          var st = ch.current, err = ch.reason;
          if (st === 'connected') {
            clearTimeout(dropT); dropT = 0;
            if (scores && (opt.tv || opt.onBattle)) {
              results = results || resultLink(realtime, scores, opt);
              results.recover();
            }
            if (ready) return;
            // Subscribe only once. Reattaching a connection must not duplicate the listener.
            var firstAttach = !channel;
            channel = channel || realtime.channels.get(name, { modes: [opt.tv ? 'SUBSCRIBE' : 'PUBLISH'] });
            var p = opt.tv && firstAttach ? channel.subscribe(function (m) {
              if (!dead && m && m.clientId) opt.onMessage(m.clientId, m.data, m.timestamp);
            }) : channel.attach();
            Promise.resolve(p).then(function () {
              if (dead) return;
              if (realtime.connection.state !== 'connected') return;
              ready = everReady = true; clearTimeout(connT);
              opt.onState('ready');
            }, function (e) { down(why(e, 'connect')); });
          } else if (st === 'failed') {
            down(why(err, everReady ? 'drop' : isToken(err) ? 'token' : 'connect'));
          } else if (st === 'suspended') {
            down(why(err, everReady ? 'drop' : 'connect'));
          } else if (st === 'disconnected' && !everReady && err && ((+err.code >= 40000 && +err.code < 50000) || (+err.statusCode >= 400 && +err.statusCode < 500))) {
            down(why(err, 'token'));          // Ably refused the token request (wrong key / app, bad signature, quota)
          } else if ((st === 'disconnected' || st === 'connecting') && everReady && !dropT) {
            if (isQuota(err)) return down('quota');
            ready = false;
            opt.onState('retrying', 'drop');
            // a short blip is fine (the SDK reconnects); longer than DROP_MS -> polling fallback
            dropT = setTimeout(function () { down('drop'); }, DROP_MS);
          }
        });
      }, function (e) { down(e && e.status === 409 ? 'off' : 'token'); });
    }).catch(function () { down('sdk'); });

    return {
      isReady: function () { return ready && !dead; },
      feedback: function (data) {
        if (!ready || dead || !opt.tv || !results) return;
        return results.publish(data);
      },
      publish: function (data) {
        if (!ready || dead || !channel) return Promise.reject(new Error('not_ready'));
        return Promise.resolve(channel.publish('in', data)).catch(function (e) {
          if (isQuota(e)) down('quota'); else if (e && (+e.code === 40160 || isToken(e))) down('token');
          throw e;
        });
      },
      close: close
    };
  }
  // Private WebRTC offer/answer channels have their own limited token. The
  // regular Ably link stays available during negotiation and on every error.
  function signal(opt) {
    var dead = false, attached = false, client, grants;
    var url = (opt.tv ? '/admin/local-token' : '/local-token') +
      '?game=' + encodeURIComponent(opt.game) + '&room=' + encodeURIComponent(opt.room);
    function authorize() {
      var headers = opt.tv ? { 'X-Admin-Token': GameGroup.adminToken() } : WWYF.playerHeaders();
      if (opt.tv && !headers['X-Admin-Token']) return Promise.reject(new Error('no_host'));
      return WWYF.request('GET', url, null, headers);
    }
    function close() {
      dead = true;
      if (client) try { client.close(); } catch (_) {}
    }
    function down() {
      if (dead) return;
      close(); opt.onDown();
    }
    Promise.all([loadSdk(), authorize()]).then(function (result) {
      if (dead) return;
      var Ably = result[0], first = grants = result[1];
      client = new Ably.Realtime({
        echoMessages: false, closeOnUnload: true,
        authCallback: function (_, cb) {
          if (first) { var token = first.tokenRequest; first = null; cb(null, token); return; }
          authorize().then(function (r) { cb(null, r.tokenRequest); }, function () { cb('token', null); down(); });
        }
      });
      client.connection.on(function (ch) {
        if (dead) return;
        if (['failed', 'closed', 'disconnected', 'suspended'].includes(ch.current)) { down(); return; }
        if (ch.current !== 'connected' || attached) return;
        attached = true;
        Promise.resolve().then(function () {
          if (dead) return;
          var inbox = client.channels.get(grants.receive, { modes: ['SUBSCRIBE'] });
          if (inbox.on) inbox.on('failed', down);
          return inbox.subscribe(function (msg) {
            if (dead || !msg || (opt.tv && !msg.clientId)) return;
            opt.onMessage(msg.clientId, msg.data);
          });
        }).then(function () { if (!dead) opt.onReady(); }).catch(down);
      });
    }).catch(down);
    return {
      close: close,
      send: function (id, data) {
        if (dead || !attached || (opt.tv && !/^[\w-]{1,40}$/.test(id || '')))
          return Promise.reject(new Error('local_off'));
        var dest = grants.send + (opt.tv ? id : '');
        return client.channels.get(dest, { modes: ['PUBLISH'] }).publish('signal', data);
      }
    };
  }

  // A clock estimate is for diagnostics only. The lowest-RTT recent sample limits
  // the effect of slow reads. Never use wall-clock estimates to order player input.
  function clock() {
    var samples = [];
    function best() {
      var now = performance.now();
      samples = samples.filter(function (s) { return now - s.end < 30000; });
      return samples[0];
    }
    return {
      sample: function (stamp, start, serverMs) {
        var end = performance.now(), rtt = end - start;
        if (!Number.isFinite(stamp) || !Number.isFinite(rtt) || rtt < 0 || rtt > 800) return;
        best();
        // The server stamps its response after waiting for storage. That
        // processing time is separate from the two network legs.
        if (Number.isFinite(serverMs) && serverMs > 0) rtt -= Math.min(serverMs, rtt);
        samples.push({ end: end, delta: stamp - end + rtt / 2, rtt: rtt });
        samples.sort(function (a, b) { return a.rtt - b.rtt; });
        samples.length = Math.min(samples.length, 32);
      },
      time: function (at) { var sample = best(); return sample ? Math.round(at + sample.delta) : 0; }
    };
  }

  // Both sides retry on the next state refresh after backoff. Each callback is
  // scoped to one live handle, even if a token request outlives the lobby.
  function link(opt) {
    var identity, handle = null, game = null, retryAt = 0, state = 'off', reason = '';
    var draining = null, drainTimer = 0, primeTimer = 0, primed = false, version = 0;
    function cancelProbe() {
      clearTimeout(primeTimer); primeTimer = 0; version++;
    }
    function prime(id) {
      // One staggered early check when phone and TV start together. No extra
      // loop when the TV is absent, HTTP inputs work throughout setup.
      primed = true;
      var ticket = version;
      loadSdk().catch(function () {});
      primeTimer = setTimeout(function () {
        if (version !== ticket || document.hidden) return;
        WWYF.request('GET', '/rt-ready').then(function (s) {
          if (ticket === version && s.active && s.gameId === id && game === id) sync(id, true);
        }).catch(function () {});
      }, 420 + Math.floor(Math.random() * 300));
    }
    function finishDrain() {
      clearTimeout(drainTimer);
      if (draining) draining.close();
      draining = null;
    }
    function change(next, why) {
      if (state === next && reason === (why || '')) return;
      state = next; reason = why || '';
      if (opt.onState) opt.onState(state, reason);
    }
    function close() {
      finishDrain();
      cancelProbe(); primed = false;
      var old = handle;
      handle = null; game = null; identity = null; retryAt = 0;
      if (old) old.close();
      change('off');
    }
    function sync(id, enabled, waiting) {
      var credential = opt.tv ? window.GameGroup && GameGroup.adminToken() : WWYF.getPlayer && WWYF.getPlayer()?.token;
      if (id !== game || credential !== identity) { close(); game = id; identity = credential; }
      if (!opt.tv && !enabled && id && waiting && !primed && !handle) prime(id);
      else if (enabled || !waiting) cancelProbe();
      if (!enabled) {
        // Phones learn of the host switch on their next /me refresh. Continue
        // listening on this game only while HTTP polling takes over.
        if (opt.tv && handle && handle.isReady()) {
          finishDrain();
          draining = handle; handle = null; retryAt = 0;
          drainTimer = setTimeout(finishDrain, 5000);
          change('off');
        } else if (handle || state !== 'off') close();
        return;
      }
      if (!id || handle || performance.now() < retryAt) return;
      change('connecting');
      var conn = handle = window.WWYF_RT.connect({
        tv: opt.tv, onBattle: function (data) {
          if (handle === conn && opt.onBattle) opt.onBattle(data);
        }, onMessage: function (sender, data, timestamp) {
          if ((handle === conn || draining === conn) && opt.onMessage) opt.onMessage(sender, data, timestamp);
        },
        onState: function (st, why) {
          if (handle !== conn) return;
          if (st === 'ready') finishDrain();
          if (st === 'down') {
            retryAt = performance.now() + (why === 'quota' ? 120000 : 15000);
            handle = null;
          }
          change(st === 'ready' ? 'ably' : 'poll', why);
        }
      });
    }
    return {
      sync: sync, close: close,
      get state() { return state; }, get reason() { return reason; },
      get ready() { return !!handle && handle.isReady(); },
      feedback: function (data) { if (handle && handle.feedback) return handle.feedback(data); },
      publish: function (data) { return handle.publish(data); }
    };
  }
  window.WWYF_RT = { signal: signal, connect: connect, link: link, clock: clock, SDK: SDK };
})();
