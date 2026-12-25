/* One self-contained parcel per card or stage. SVG fragment URLs share the
   document namespace, including when a mounted stage is temporarily hidden. */
(function () {
  'use strict';
  let serial = 0;
  function markup() {
    const prefix = 'gd-box-' + (++serial) + '-';
    const paint = name => 'url(#' + prefix + name + ')';
    const tone = key => 'var(--gd-' + key + ')';
    function silk(id, angle, stops) {
      return '<linearGradient id="' + prefix + id + '" gradientTransform="rotate(' + angle + ' .5 .5)">' +
        stops.map(([offset,key]) => '<stop offset="' + offset + '%" style="stop-color:' + tone(key) + '"/>').join('') +
        '</linearGradient>';
    }
    const rays = [0,60,120,180,240,300].map(angle =>
      '<path transform="rotate(' + angle + ')" d="M0 0V-15M-4-11L0-7L4-11M-3-5L0-2L3-5"/>').join('');
    function sparkle(x,y,scale) {
      return `<g transform="translate(${x} ${y}) scale(${scale})">
        <path d="M0 -19 Q1 -2 13 0 Q1 1 0 19 Q-2 1 -13 0 Q-2 -2 0 -19" fill="${tone('shine')}"/>
        <circle r="2.8" fill="#fff"/>
      </g>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" class="gd-present" viewBox="0 0 400 340" width="100%" height="100%"
        preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false" stroke-linecap="round" stroke-linejoin="round">
      <defs>
        ${silk('wrap',64,[[0,'paper-light'],[38,'paper'],[78,'paper-low'],[100,'paper-deep']])}
        ${silk('side',45,[[0,'paper-low'],[55,'paper-deep'],[100,'shade']])}
        ${silk('rim',9,[[0,'paper'],[18,'paper-light'],[54,'paper'],[90,'paper-low'],[100,'paper']])}
        ${silk('band',4,[[0,'bronze'],[5,'gold'],[14,'shine'],[31,'lemon'],[70,'gold'],[89,'amber'],[97,'gold'],[100,'bronze']])}
        ${silk('lid-band',90,[[0,'shine'],[24,'lemon'],[70,'gold'],[93,'amber'],[100,'lemon']])}
        ${silk('fold',69,[[0,'amber'],[34,'bronze'],[55,'copper'],[100,'amber']])}
        ${silk('bow',32,[[0,'gold'],[12,'shine'],[27,'lemon'],[51,'gold'],[72,'amber'],[91,'bronze'],[100,'amber']])}
        ${silk('knot',60,[[0,'bronze'],[16,'lemon'],[30,'shine'],[61,'gold'],[83,'amber'],[100,'bronze']])}
        ${silk('tail',113,[[0,'bronze'],[23,'gold'],[42,'shine'],[53,'lemon'],[74,'gold'],[100,'amber']])}
        <radialGradient id="${prefix}shadow">
          <stop stop-color="#180b1a" stop-opacity=".52"/><stop offset=".7" stop-color="#180b1a" stop-opacity=".24"/>
          <stop offset="1" stop-color="#180b1a" stop-opacity="0"/>
        </radialGradient>
        <pattern id="${prefix}foil" patternUnits="userSpaceOnUse" width="72" height="70" patternTransform="rotate(6)">
          <g stroke="${tone('lemon')}" stroke-width="1.8" fill="none" transform="translate(19 17) rotate(17)">${rays}</g>
          <path d="M53 40Q54 50 61 51Q54 52 53 62Q52 52 45 51Q52 50 53 40" fill="${tone('lemon')}"/>
          <g fill="${tone('shine')}"><circle cx="14" cy="55" r="1.8"/><circle cx="57" cy="12" r="2.2"/><circle cx="38" cy="34" r="1.3"/></g>
        </pattern>
      </defs>
      <ellipse cx="202" cy="299" rx="181" ry="30" transform="rotate(3 202 299)" fill="${paint('shadow')}"/>
      <g class="gd-parcel">
        <path d="M61 137L116 107L338 125V270Q338 279 331 283L290 308Q284 311 277 310L69 289Q61 288 61 279Z" fill="${paint('side')}" stroke="${tone('shade')}" stroke-width="3"/>
        <path d="M61 137L284 157V305Q284 311 277 310L69 289Q61 288 61 279Z" fill="${paint('wrap')}"/>
        <path d="M63 153L284 173V307L64 286Z" fill="${paint('foil')}" opacity=".48"/>
        <path d="M287 170L335 144V275L287 305Z" fill="${paint('foil')}" opacity=".22"/>
        <path d="M64 162V279Q64 286 71 286L277 307" fill="none" stroke="#fff" stroke-width="2" opacity=".23"/>
        <path d="M283 166V304" fill="none" stroke="${tone('paper-light')}" stroke-width="3" opacity=".7"/>
        <path d="M302 161L323 147V287L302 300Z" fill="${paint('fold')}"/>
        <path d="M305 163V294M320 149V286" stroke="${tone('lemon')}" stroke-width="1.5" opacity=".64"/>
        <path d="M149 156L200 161V302L149 297Z" fill="${tone('shade')}" opacity=".56"/>
        <path d="M146 153L196 158V302L146 297Z" fill="${paint('band')}"/>
        <path d="M152 167V295M191 171V299" stroke="${tone('shine')}" stroke-width="1.5" opacity=".75"/>
        <path d="M61 139L284 160L338 126V153L284 185L61 161Z" fill="${tone('shade')}" opacity=".45"/>
        <path d="M62 136L112 107L338 125L284 160Z" fill="${tone('shade')}"/>
        <path d="M66 138L284 158L335 127" stroke="${tone('paper-light')}" stroke-width="3" fill="none"/>

        <g class="gd-lid">
          <path d="M51 117Q51 112 56 109L105 83Q109 81 115 81L343 102Q349 103 349 108V137Q349 143 344 146L294 175Q291 177 285 176L57 154Q51 153 51 147Z" fill="${paint('side')}" stroke="${tone('shade')}" stroke-width="3"/>
          <path d="M52 112L109 82L346 104L292 135Z" fill="${tone('paper-light')}"/>
          <path d="M52 112L292 135V169Q292 177 285 176L57 154Q51 153 51 147V117Z" fill="${paint('rim')}"/>
          <path d="M55 117L289 139V170L55 149Z" fill="${paint('foil')}" opacity=".22"/>
          <path d="M56 114L291 136L344 106" fill="none" stroke="#fff" stroke-width="2.4" opacity=".54"/>
          <path d="M55 149L289 172L345 141" fill="none" stroke="${tone('lemon')}" stroke-width="1.4" opacity=".63"/>
          <path d="M76 99L102 87L333 111L309 126Z" fill="${paint('bow')}"/>
          <path d="M307 126L332 112V152L307 167Z" fill="${paint('fold')}"/>
          <path d="M143 122L200 91L251 95L198 128Z" fill="${paint('bow')}"/>
          <path d="M143 122L198 128V168L143 162Z" fill="${paint('lid-band')}"/>
          <path d="M149 126V161M192 131V165" stroke="${tone('shine')}" stroke-width="1.8"/>
          <path d="M143 123L198 128" stroke="${tone('shine')}" stroke-width="3"/>

          <path d="M199 101C160 101 134 115 120 134L100 169L121 161L135 180Q144 134 193 119ZM198 105Q219 90 245 107T279 164L255 157L243 173Q237 136 196 118Z" opacity=".34" fill="${tone('shade')}"/>
          <path d="M194 102C166 93 124 104 96 160L119 153L132 172Q146 130 197 113Z" fill="${paint('tail')}" stroke="${tone('bronze')}" stroke-width="1.8"/>
          <path d="M198 100C241 89 263 115 276 157L255 150L242 166Q230 126 197 115Z" fill="${paint('tail')}" stroke="${tone('bronze')}" stroke-width="1.8"/>
          <path d="M105 151Q139 101 183 106M248 153Q232 120 208 112" stroke="${tone('shine')}" stroke-width="2" fill="none"/>

          <g class="gd-tag">
            <path d="M201 103Q261 124 257 163" stroke="${tone('bronze')}" fill="none" stroke-width="4"/>
            <path d="M201 103Q261 124 257 163" stroke="${tone('shine')}" fill="none" stroke-width="1.8"/>
            <g transform="translate(257 164) rotate(18)">
              <path d="M-9 -9H9L28 9V61Q28 66 23 66H-23Q-28 66 -28 61V9Z" fill="${tone('shade')}" opacity=".36" transform="translate(4 5)"/>
              <path d="M-9 -9H9L28 9V61Q28 66 23 66H-23Q-28 66 -28 61V9Z" fill="#fff8dc" stroke="${tone('bronze')}" stroke-width="2"/>
              <path d="M-8 -5H8L24 11V62H-24V11Z" fill="none" stroke="#bc8644" stroke-dasharray="3 3" stroke-width="1.2"/>
              <circle r="5.8" fill="#c89752"/><circle r="3.2" fill="#643a24"/>
              <path d="M0 -1V-12" stroke="${tone('lemon')}" stroke-width="2.3"/>
              <path d="M-2 39Q-11 40 -11 34Q-20 34 -17 27L-22 19Q-13 22 -9 17Q-9 24 -4 24Q-6 31 1 31Z" fill="#126756"/>
              <path d="M1 38Q-1 30 4 26Q4 16 11 19L17 11Q15 21 21 22Q14 26 19 30Q10 30 11 36Z" fill="#42976a"/>
              <path d="M0 40L-14 25M1 38L14 21" stroke="#c3d886" stroke-width="1.3" fill="none"/>
              <g fill="#cb263c" stroke="#a92335" stroke-width="1.2"><circle cx="-6" cy="39" r="5.7"/><circle cx="6" cy="40" r="6"/><circle cx="-1" cy="48" r="6.4"/></g>
              <path d="M-9 38L-8 37M3 39L4 38M-4 47L-3 46" stroke="#ffc2a3" stroke-width="2.3"/>
            </g>
          </g>

          <g class="gd-bow">
            <path d="M190 104C145 114 94 106 87 83Q79 59 111 52Q155 63 190 104Z" fill="${paint('fold')}" stroke="${tone('bronze')}" stroke-width="2"/>
            <path d="M188 105Q138 82 101 88Q130 107 188 105Z" fill="${tone('gold')}" opacity=".57"/>
            <path d="M190 104Q153 78 123 76Q92 71 89 87Q79 75 89 51Q96 27 116 25C151 22 173 68 196 94Z" fill="${paint('bow')}" stroke="${tone('bronze')}" stroke-width="2"/>
            <path d="M90 79Q99 65 128 72Q153 77 184 99M95 49Q110 16 143 43" fill="none" stroke="${tone('shine')}" stroke-width="3"/>
            <path d="M112 36Q131 29 157 61Q128 42 112 36Z" fill="#fff" opacity=".51"/>
            <path d="M140 57Q163 68 187 94Q154 69 140 57Z" fill="${tone('bronze')}" opacity=".47"/>
            <path d="M201 102Q250 50 290 57Q315 68 301 90Q285 116 204 107Z" fill="${paint('fold')}" stroke="${tone('bronze')}" stroke-width="2"/>
            <path d="M205 104Q243 88 288 86Q261 111 205 104Z" fill="${tone('gold')}" opacity=".54"/>
            <path d="M197 96C235 48 273 11 294 42Q313 67 303 86C302 65 250 77 206 104Z" fill="${paint('knot')}" stroke="${tone('bronze')}" stroke-width="2"/>
            <path d="M210 99C236 82 283 62 300 76M237 57Q269 24 286 41" fill="none" stroke="${tone('shine')}" stroke-width="3"/>
            <path d="M214 90Q238 68 268 59Q246 62 214 90Z" fill="${tone('bronze')}" opacity=".46"/>
            <path d="M181 87Q192 79 208 85Q216 93 212 112Q208 121 182 116Q175 108 181 87Z" fill="${paint('knot')}" stroke="${tone('bronze')}" stroke-width="2"/>
            <path d="M184 91Q195 86 206 89M184 94Q181 102 184 108" stroke="${tone('shine')}" stroke-width="3" fill="none"/>
          </g>
        </g>
      </g>
      <g class="gd-sparks">
        ${sparkle(49,66,.89)}${sparkle(27,99,.39)}${sparkle(329,45,.67)}
        ${sparkle(367,171,1.02)}${sparkle(355,203,.38)}${sparkle(41,251,.58)}
        ${sparkle(151,132,.57)}${sparkle(276,40,.46)}
      </g>
    </svg>`;
  }
  window.GiftPresent = { markup };
})();
