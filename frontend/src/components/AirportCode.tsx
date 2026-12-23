import type { FlightSegment } from '../types/flight';
import { terminalLabel, terminalName } from '../utils/flightServices';
import { useOperations } from './FlightOperations';

/** Keep the code and terminal on the same baseline, including a change of terminals. */
export function AirportCode({
  segment,
  arrival = false,
  onward,
}: {
  segment: FlightSegment;
  arrival?: boolean;
  onward?: FlightSegment;
}) {
  const { terminal, terminalPending } = useOperations();
  function at(s: FlightSegment, inbound: boolean) {
    const entry = terminal(s, inbound);
    const label = !entry && terminalPending(s) ? '…' : terminalLabel(entry?.terminal);
    const note = entry?.usual ? '（常用航廈，請以當日公告為準）' : '';
    return {
      label: label === '未提供' ? '' : label,
      title: (inbound ? '抵達' : '出發') + terminalName(label) + note,
    };
  }
  const code = arrival ? segment.destinationCode : segment.originCode;
  const first = at(segment, arrival);
  const next = onward && at(onward, false);
  const change = next && next.label && next.label !== first.label;
  const title = next ? first.title + '、' + next.title : first.title;
  return (
    <span role="group" className="airport-code" title={title} aria-label={code + ' ' + title}>
      {code}{first.label && ' ' + first.label}{change && (first.label ? ' → ' : ' 轉乘 ') + next.label}
    </span>
  );
}
