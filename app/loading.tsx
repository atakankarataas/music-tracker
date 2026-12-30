export default function Loading() {
  return (
    <div className="dialog" role="status">
      <div className="title-bar"><span>atakan.fm</span></div>
      <div className="dialog-body">
        <div><p>Opening your archive…</p><span className="loading-bar"><i /></span></div>
      </div>
    </div>
  );
}
