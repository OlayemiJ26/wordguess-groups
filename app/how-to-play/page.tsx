import Link from "next/link";

export const metadata = { title: "How to play & scoring — WordRush" };

const T = ({ w, s }: { w: string; s: string }) => (
  <span className="ex-tiles">
    {[...w].map((c, i) => (
      <span key={i} className={`mt ${s[i] === "g" ? "correct" : s[i] === "y" ? "present" : "absent"}`}>
        {c}
      </span>
    ))}
  </span>
);

export default function HowTo() {
  return (
    <div className="prose" style={{ maxWidth: 780, margin: "0 auto" }}>
      <h1>How to play</h1>
      <p className="muted">
        Jump to: <a href="#basics">The basics</a> · <a href="#modes">Game modes</a> · <a href="#scoring">Scoring</a> ·{" "}
        <a href="#league">H2H league</a> · <a href="#notifications">Notifications</a> · <a href="#faq">FAQ</a>
      </p>

      <h2 id="basics">The basics</h2>
      <ul>
        <li>Find the hidden five-letter English word in <b>six guesses</b>.</li>
        <li>Every guess must be a real five-letter English word. Made-up words are rejected and don’t use up a guess.</li>
        <li>
          After each guess the tiles flip to show how close you were:
          <ul>
            <li>
              <T w="CRANE" s="gxxxx" /> <b>Green</b>: right letter, right spot.
            </li>
            <li>
              <T w="CRANE" s="xyxxx" /> <b>Yellow</b>: the letter is in the word, but in a different spot.
            </li>
            <li>
              <T w="CRANE" s="xxxxx" /> <b>Grey</b>: the letter isn’t in the word (or not as many times as you used it).
            </li>
          </ul>
        </li>
        <li>The clock runs from the moment the word starts. Your finishing time and the time for each guess are shown at the end.</li>
        <li>
          Tap <b>See meaning</b> after a word to read its definition, and <b>Hide meaning</b> to fold it away.
        </li>
        <li>
          Word types: <b>Any</b>, or words with exactly <b>0, 1, 2, 3 or 4 vowels</b> (A, E, I, O, U). “No vowels” words lean on Y,
          like NYMPH, CRYPT or GLYPH.
        </li>
      </ul>

      <h2 id="modes">Game modes</h2>
      <h3>🎯 Solo</h3>
      <p>Enter a name and play as a guest. Unlimited words, timed, with your stats saved on this device.</p>
      <h3>👥 Group game: Together</h3>
      <p>
        The host shares a 6-digit PIN or invite link. Everyone plays the <b>same word at the same time</b>. A round ends when every
        player is done, the time limit (up to 10 minutes) runs out, or the host ends it. Then the word, the round results and the
        leaderboard are shown, and the host starts the next round.
      </p>
      <h3>🏃 Group game: Own pace</h3>
      <p>
        Same words for everyone, but <b>no waiting</b>. As soon as you finish a word you can start the next one. Each word has
        its own clock that starts when you press <b>Next word</b>. The game ends when everyone has finished every word, or the
        host presses <b>End game</b>.
      </p>
      <h3>Seeing what everyone’s doing</h3>
      <ul>
        <li>
          Open the <b>🏆 Leaderboard</b> bar at the top of the game at any time. <b>Summary</b> shows rank, words solved and total
          points. <b>Detailed</b> shows each player’s points split into solve, speed and attempts, plus average time.
        </li>
        <li>
          Tap any player to see the words they played and their guesses. To stop spoilers, letters for a word stay hidden until
          that round is over (Together) or until you’ve finished that word yourself (Own pace).
        </li>
      </ul>

      <h2 id="scoring">Scoring</h2>
      <p>Every word is scored out of <b>1,000 points</b>, in three parts. You only score if you solve the word.</p>
      <table>
        <thead>
          <tr>
            <th>Part</th>
            <th>Points</th>
            <th>How it works</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>✅ Solve bonus</td>
            <td>400</td>
            <td>For getting the word, however many guesses it takes.</td>
          </tr>
          <tr>
            <td>⚡ Speed</td>
            <td>0 – 300</td>
            <td>300 if instant, falling steadily to 0 at the time limit. Half the time used = 150.</td>
          </tr>
          <tr>
            <td>🎯 Attempts</td>
            <td>50 – 300</td>
            <td>Guess 1: 300 · 2: 250 · 3: 200 · 4: 150 · 5: 100 · 6: 50</td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>Not solving scores 0</b>, so even the slowest solve (400 + 0 + 50 = 450) beats a miss by a clear margin.
      </p>
      <p>Examples with a 10-minute limit:</p>
      <ul>
        <li>Solved in 1 minute on guess 3: 400 + 270 + 200 = <b>870</b></li>
        <li>Solved in 5 minutes on guess 4: 400 + 150 + 150 = <b>700</b></li>
        <li>Solved in 9½ minutes on guess 6: 400 + 15 + 50 = <b>465</b></li>
        <li>Not solved: <b>0</b></li>
      </ul>
      <p>
        <b>Group leaderboard</b>: total points across all words. Ties go to whoever solved more words, then to the lower total
        time.
      </p>

      <h2 id="league">⚔️ H2H league</h2>
      <ul>
        <li>
          No account needed. Join with your <b>full name</b> and you get a personal <b>4-digit PIN</b>. Your device remembers you. On
          another device, open the league and pick your name and enter your PIN, or use your personal link (under 🔑 on the league
          page). Lost your PIN? The organiser can look it up.
        </li>
        <li>
          An organiser creates the league and shares the code or link. At least <b>4 players</b>.
        </li>
        <li>
          Everyone plays everyone <b>twice</b>, a first leg and a second leg, like a football league. All first-leg matches come
          first, then the reverse fixtures with home and away swapped. With an odd number of players, one player sits out each
          matchday.
        </li>
        <li>
          In each match both players get the <b>same word</b> and play it on their own time. Each scores points as above. The
          match result appears once both have played.
        </li>
        <li>
          <b>Win = 3 points</b>, <b>draw = 1 point each</b> (equal scores, including both failing to solve), <b>loss = 0</b>.
        </li>
        <li>
          Your word score counts as <b>goals for (GF)</b>, and your opponent’s as goals against (GA). The table is sorted by points,
          then GF, then goal difference.
        </li>
        <li>
          <b>On the spot</b> leagues open every match straight away. <b>Daily</b> leagues open one matchday per day at midnight UK
          time, so each player plays one match a day.
        </li>
        <li>
          <b>Deadlines (daily leagues, optional):</b> the organiser chooses what happens to missed matches. With no deadline, a
          missed match can be played any time until the league ends. With a deadline (same day, 2 days, 3 days or a week), a player
          who hasn’t played by then <b>forfeits</b> and loses the match, shown as <b>FF</b>. Their opponent gets the 3 points even if
          they scored 0. If both players miss it, both lose. A match you’ve already started can still be finished within its time limit.
        </li>
        <li>
          Your opponent’s score and guesses stay hidden until you’ve played the match. Everyone can see a match’s letters once both
          players have finished it.
        </li>
        <li>The organiser can end the league early. Matches that weren’t completed don’t count.</li>
      </ul>

      <h2 id="notifications">🔔 Notifications</h2>
      <p>
        Tap <b>🔔 Notify me</b> in a group game or league and choose <b>Allow</b>. You’ll get a notification on your phone or computer
        even when WordRush isn’t open:
      </p>
      <ul>
        <li>
          <b>Group games:</b> when the host starts the game, when each round starts, when a round ends (with the word and your rank),
          and the final result.
        </li>
        <li>
          <b>Leagues:</b> when the league kicks off, when your opponent has played your match (with their score, never their guesses), a
          reminder every 6 hours until you play it,
          your match result, the morning a new matchday opens (daily leagues), on a match’s last day before the deadline, and if
          the league is ended or reopened.
        </li>
      </ul>
      <p>
        <b>iPhone and iPad:</b> Apple only allows website notifications once the site is on your Home Screen. In Safari, tap{" "}
        <b>Share → Add to Home Screen</b>, open WordRush from the Home Screen, sign in to your league with your name and PIN, then tap{" "}
        <b>🔔 Notify me</b>. This needs iOS 16.4 or later. Android phones and computers work straight from the browser.
      </p>
      <p>
        To stop notifications for a game, tap <b>🔔 On</b>. To stop them completely, turn notifications off for WordRush in your phone
        or browser settings.
      </p>

      <h2 id="faq">FAQ</h2>
      <p>
        <b>Do players need an account?</b> No. Group games just need the game PIN (or link) and a name. Leagues need your full name,
        and you get a personal 4-digit PIN to sign back in on other devices.
      </p>
      <p>
        <b>What if I refresh or lose signal?</b> Rejoin with the same link on the same device and you’ll carry on where you left
        off. The clock keeps running.
      </p>
      <p>
        <b>Can a letter appear twice?</b> Yes. If you guess a letter more times than it appears, the extra copies show grey.
      </p>
    </div>
  );
}
