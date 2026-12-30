import Link from "next/link";

import { XpIcon } from "@/components/xp-icon";

export default function NotFound() {
  return (
    <div className="dialog">
      <div className="title-bar"><span>File not found</span></div>
      <div className="dialog-body">
        <XpIcon name="error" size={44} />
        <div>
          <h1>Nothing here</h1>
          <p>This item is not part of your listening history.</p>
          <Link className="button" href="/">Back to overview</Link>
        </div>
      </div>
    </div>
  );
}
