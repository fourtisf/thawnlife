import { ATTACH_LABELS, ATTACH_LIMITS, type AttachKey } from '../lib/forms';

/** Attachment inputs (`r_<key>`); empty means none. */
export function RewardFields() {
  return (
    <div className="grid2">
      {(Object.keys(ATTACH_LIMITS) as AttachKey[]).map((k) => (
        <label key={k}>
          {ATTACH_LABELS[k]} (≤ {ATTACH_LIMITS[k].toLocaleString('en-US')})
          <input name={'r_' + k} inputMode="numeric" pattern="[0-9 ,_]*" placeholder="0" />
        </label>
      ))}
    </div>
  );
}
