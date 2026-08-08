/**
 * PowerDialerModal.tsx - Action Control Toolbar
 */

export function PowerDialerControls({ dialer, voiceStatus }: { dialer: any; voiceStatus: string }) {
  const isCallConnected = voiceStatus === 'connected';

  return (
    <div class="card bg-base-100 shadow-lg border border-base-300 p-4 space-y-4">
      {/* Top Automation Settings Bar */}
      <div class="flex items-center justify-between border-b pb-3 text-sm">
        <div class="flex items-center gap-2">
          <span class="font-bold">⚡ Auto-Dial Next:</span>
          <input
            type="checkbox"
            class="toggle toggle-primary toggle-sm"
            checked={dialer.autoDialEnabled}
            onChange={(e) => dialer.setAutoDialEnabled(e.currentTarget.checked)}
          />
        </div>

        {/* Countdown Visual Indicator */}
        {dialer.countdown !== null && (
          <div class="flex items-center gap-2 text-warning font-bold animate-pulse">
            <span>Calling next in {dialer.countdown}s...</span>
            <button
              type="button"
              class="btn btn-xs btn-outline btn-warning"
              onClick={dialer.clearTimer}
            >
              ⏸️ Pause
            </button>
          </div>
        )}
      </div>

      {/* Disposition / Control Area */}
      <div class="flex flex-wrap gap-2 justify-center">
        {/* CATEGORY 2: IN-CALL ACTION SWAP */}
        {dialer.inCallActionTaken ? (
          <div class="w-full flex items-center justify-between bg-success/10 border border-success p-3 rounded-lg">
            <span class="text-success font-bold text-sm">
              ✅ Action Saved! You are still connected live.
            </span>
            <button
              type="button"
              class="btn btn-success text-white btn-md font-bold gap-2"
              onClick={dialer.handleNextLeadClick}
            >
              Next Lead ➔
            </button>
          </div>
        ) : (
          /* CATEGORY 2 & 3 DISPOSITION BUTTONS */
          <>
            {/* Live In-Call Action 1 */}
            <button
              type="button"
              class="btn btn-primary btn-sm"
              disabled={!isCallConnected}
              onClick={() => {
                // Open Send Cash Offer modal -> On submit call dialer.handleInCallActionComplete()
              }}
            >
              💵 Send Cash Offer
            </button>

            {/* Live In-Call Action 2 */}
            <button
              type="button"
              class="btn btn-info btn-sm text-white"
              disabled={!isCallConnected}
              onClick={() => {
                // Open Follow-Up modal -> On submit call dialer.handleInCallActionComplete()
              }}
            >
              📅 Schedule Follow-up
            </button>

            {/* Terminal Actions */}
            <button
              type="button"
              class="btn btn-warning btn-sm"
              onClick={() => dialer.handleTerminalDisposition('No Answer')}
            >
              📵 No Answer
            </button>

            <button
              type="button"
              class="btn btn-error btn-sm text-white"
              onClick={() => dialer.handleTerminalDisposition('Dead')}
            >
              💀 Dead
            </button>

            <button
              type="button"
              class="btn btn-accent btn-sm text-white"
              onClick={() => dialer.handleTerminalDisposition('Qualify')}
            >
              ⭐ Qualify to Lead
            </button>
          </>
        )}
      </div>
    </div>
  );
}