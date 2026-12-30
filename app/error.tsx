"use client";

import { XpIcon } from "@/components/xp-icon";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="dialog" role="alert">
      <div className="title-bar"><span>atakan.fm</span></div>
      <div className="dialog-body">
        <XpIcon name="error" size={44} />
        <div>
          <h1>Your archive could not be opened</h1>
          <p>Your play history is safe. This is only a problem reading it.</p>
          <button onClick={reset} type="button">Try again</button>
        </div>
      </div>
    </div>
  );
}
