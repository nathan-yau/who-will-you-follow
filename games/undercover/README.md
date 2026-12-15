# 在座各位都係_ _（誰是臥底）— basic version

Classic Who is the Undercover. Uses the shared event theme and individual sign-in. API `/api/undercover/*` (`server/api.mjs`, blob store `game-undercover`).

**Host (`admin/`, same PIN as 同樂場)**: set 平民 / 臥底 words + 臥底人數 (tap to cycle 1–3) → 玩法說明 (5 slides, ‹ › or 自動 6/10/15 s)
→ 發牌開始 (needs ≥ 臥底×2+1 players; random speaking order) → players describe in order (TV) → 開始投票 (時限 tap to cycle: 不限/20/30/45/60/90 s)
→ votes close when everyone voted / time is up / 結束投票 → TV reveals who is out + their role (tie / no votes = nobody out)
→ 下一輪 (new order) or 公佈勝負 → TV shows the winner, both words and the undercovers → 新一場 (players kept) / 再發牌.

**Win**: all undercovers out → 平民勝利; undercovers ≥ civilians → 臥底勝利.

**Players**: join through the shared picker (one by one, taken characters locked). Phone: waiting screen with the bubble-battle pad,
tap-to-flip word card (own word only — the server never sends a phone its role), voting on the remaining characters, 你已出局, result.
Joining mid-game = watch, play the next game. TV: shared bubble-battle waiting screen + QR, how-to slides, player grid with speaking order,
vote meter (X / N + countdown), elimination reveal, win screen with confetti.

The waiting screen uses the [shared bubble battle](../../README.md#shared-warm-up) with Ably and automatic HTTP fallback. The TV refreshes the lobby roster every 700 ms and polls the main game every second. Phones refresh every 1–1.5 s.
