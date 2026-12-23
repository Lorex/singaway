import type { FlightSegment } from '../types/flight';
import { terminalLabel, terminalName } from '../utils/flightServices';
import { shortAirport } from '../utils/places';
import { useOperations } from './FlightOperations';

function useTerminalInfo(segment: FlightSegment, arrival: boolean) {
  const { terminal, terminalPending } = useOperations();
  const entry = terminal(segment, arrival);
  const label = !entry && terminalPending(segment) ? '…' : terminalLabel(entry?.terminal);
  const note = entry?.usual ? '（常用航廈，請以當日公告為準）' : '';
  return {
    code: arrival ? segment.destinationCode : segment.originCode,
    label: label === '未提供' ? '' : label,
    name: label && label !== '未提供' && label !== '…' ? terminalName(label) : '',
    title: (arrival ? '抵達' : '出發') + terminalName(label) + note,
  };
}

export function AirportCode({ segment, arrival = false }: {
  segment: FlightSegment;
  arrival?: boolean;
}) {
  const { code, label, title } = useTerminalInfo(segment, arrival);
  return (
    <span role="group" className="airport-code" title={title} aria-label={code + ' ' + title}>
      {code}{label && ' ' + label}
    </span>
  );
}

function airportLabel(code: string) {
  const name = shortAirport(code);
  return name === code ? code : name + '（' + code + '）';
}

export function ConnectionAirports({ incoming, outgoing }: {
  incoming: FlightSegment;
  outgoing: FlightSegment;
}) {
  const from = useTerminalInfo(incoming, true);
  const to = useTerminalInfo(outgoing, false);
  const title = from.code + ' ' + from.title + '、' + to.code + ' ' + to.title;
  const change = from.code !== to.code;
  return (
    <span className="connection-place" title={title}>
      <span>{airportLabel(from.code)}{change && ' → ' + airportLabel(to.code)}</span>
      {!change && from.name && to.name && from.name !== to.name && (
        <span>{from.name} → {to.name}</span>
      )}
    </span>
  );
}
