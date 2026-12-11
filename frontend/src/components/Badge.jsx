import { label, tone } from '../utils/format';

export default function Badge({ value, text, kind }) {
  return <span className={`badge badge-${kind || tone(value)}`}>{text || label(value)}</span>;
}
