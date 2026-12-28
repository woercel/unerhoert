export type Route = 'direct' | 'direct-ipv6' | 'relay';

/** A shared screen on its way to us. */
export type ScreenStats = {
  kbps: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  codec: string | null;
  bufferMs: number | null;
  /** Since the picture started. */
  freezes: number | null;
  dropped: number | null;
};

/** Everything that goes through the connection: voice, screens and messages. */
export type LinkStats = {
  inKbps: number | null;
  outKbps: number | null;
};

export type PeerStats = {
  inKbps: number | null;
  outKbps: number | null;
  rttMs: number | null;
  lossPercent: number | null;
  route: Route | null;
  jitterMs: number | null;
  screenIn: ScreenStats | null;
  link: LinkStats;
};

export type StatsSample = {
  at: number;
  bytesIn?: number;
  bytesOut?: number;
  packetsIn?: number;
  packetsLost?: number;
  linkIn?: number;
  linkOut?: number;
  screenIn?: StatsEntry;
};

type StatsEntry = {
  id?: string;
  type: string;
  kind?: string;
  mid?: string;
  bytesReceived?: number;
  bytesSent?: number;
  packetsReceived?: number;
  packetsLost?: number;
  selectedCandidatePairId?: string;
  selected?: boolean;
  nominated?: boolean;
  state?: string;
  currentRoundTripTime?: number;
  localCandidateId?: string;
  remoteCandidateId?: string;
  candidateType?: string;
  address?: string;
  ip?: string;
  codecId?: string;
  mimeType?: string;
  jitter?: number;
  jitterBufferDelay?: number;
  jitterBufferEmittedCount?: number;
  frameWidth?: number;
  frameHeight?: number;
  framesPerSecond?: number;
  framesDropped?: number;
  freezeCount?: number;
};

export type StatsReportLike = {
  forEach(callback: (entry: StatsEntry) => void): void;
  get(id: string): StatsEntry | undefined;
};

function kbps(bytes: number | undefined, previous: number | undefined, elapsedMs: number) {
  if (bytes === undefined || previous === undefined || elapsedMs <= 0) return null;
  return Math.max(0, Math.round(((bytes - previous) * 8) / elapsedMs));
}

/**
 * Loss over the last interval, like the bitrates. The counters run from the start of the
 * connection, so their totals would bury a dropout in a long call under everything before it.
 */
function lossPercent(inbound: StatsEntry | undefined, previous: StatsSample | undefined) {
  const { packetsReceived, packetsLost } = inbound ?? {};
  if (packetsReceived === undefined || packetsLost === undefined) return null;
  if (previous?.packetsIn === undefined || previous.packetsLost === undefined) return null;
  const received = Math.max(0, packetsReceived - previous.packetsIn);
  // A late packet is counted lost first and received later, so the lost count can go down.
  const lost = Math.max(0, packetsLost - previous.packetsLost);
  return received + lost > 0 ? (lost / (received + lost)) * 100 : null;
}

/** The voice is there from the start; the sound of a shared screen joins later, with a higher mid. */
function voiceOf(current: StatsEntry | undefined, entry: StatsEntry): StatsEntry {
  return current && !(Number(entry.mid) < Number(current.mid)) ? current : entry;
}

/** Someone who stops watching and starts again gets a new place, with a higher mid. */
function latest(current: StatsEntry | undefined, entry: StatsEntry): StatsEntry {
  return current && Number(entry.mid) < Number(current.mid) ? current : entry;
}

/** The same stream one round ago; the counters of another one say nothing about this one. */
function before(entry: StatsEntry | undefined, previous: StatsEntry | undefined) {
  return entry && entry.id === previous?.id ? previous : undefined;
}

/** How long the picture waited on average over the last interval. */
function bufferMs(entry: StatsEntry | undefined, previous: StatsEntry | undefined) {
  if (entry?.jitterBufferDelay === undefined || !entry.jitterBufferEmittedCount) return null;
  const count = entry.jitterBufferEmittedCount - (previous?.jitterBufferEmittedCount ?? 0);
  const delay = entry.jitterBufferDelay - (previous?.jitterBufferDelay ?? 0);
  return count > 0 ? Math.max(0, Math.round((delay / count) * 1000)) : null;
}

/** "audio/opus" becomes "Opus", "video/VP8" stays "VP8". */
function codecName(report: StatsReportLike, entry: StatsEntry | undefined): string | null {
  const name = entry?.codecId && report.get(entry.codecId)?.mimeType?.split('/')[1];
  return name ? name[0].toUpperCase() + name.slice(1) : null;
}

function readScreen(
  report: StatsReportLike,
  entry: StatsEntry | undefined,
  previous: StatsEntry | undefined,
  elapsedMs: number,
): ScreenStats | null {
  if (!entry) return null;
  return {
    kbps: kbps(entry.bytesReceived, previous?.bytesReceived, elapsedMs),
    width: entry.frameWidth ?? null,
    height: entry.frameHeight ?? null,
    fps: entry.framesPerSecond === undefined ? null : Math.round(entry.framesPerSecond),
    codec: codecName(report, entry),
    bufferMs: bufferMs(entry, previous),
    freezes: entry.freezeCount ?? null,
    dropped: entry.framesDropped ?? null,
  };
}

export function readPeerStats(
  report: StatsReportLike,
  previous: StatsSample | undefined,
  now: number,
): { stats: PeerStats; sample: StatsSample } {
  let inbound: StatsEntry | undefined;
  let outbound: StatsEntry | undefined;
  let pair: StatsEntry | undefined;
  let transport: StatsEntry | undefined;
  let screenIn: StatsEntry | undefined;

  report.forEach((entry) => {
    if (entry.type === 'inbound-rtp' && entry.kind === 'audio') inbound = voiceOf(inbound, entry);
    if (entry.type === 'outbound-rtp' && entry.kind === 'audio') {
      outbound = voiceOf(outbound, entry);
    }
    if (entry.type === 'inbound-rtp' && entry.kind === 'video') screenIn = latest(screenIn, entry);
    if (entry.type === 'transport' && entry.selectedCandidatePairId) {
      transport = entry;
      pair = report.get(entry.selectedCandidatePairId);
    }
  });
  if (!pair) {
    report.forEach((entry) => {
      const active = entry.selected || (entry.nominated && entry.state === 'succeeded');
      if (entry.type === 'candidate-pair' && active) pair = entry;
    });
  }

  const elapsed = previous ? now - previous.at : 0;
  const linkIn = transport?.bytesReceived ?? pair?.bytesReceived;
  const linkOut = transport?.bytesSent ?? pair?.bytesSent;

  let route: Route | null = null;
  if (pair) {
    const local = pair.localCandidateId ? report.get(pair.localCandidateId) : undefined;
    const remote = pair.remoteCandidateId ? report.get(pair.remoteCandidateId) : undefined;
    const relayed = local?.candidateType === 'relay' || remote?.candidateType === 'relay';
    const address = remote?.address ?? remote?.ip ?? '';
    route = relayed ? 'relay' : address.includes(':') ? 'direct-ipv6' : 'direct';
  }

  return {
    stats: {
      inKbps: kbps(inbound?.bytesReceived, previous?.bytesIn, elapsed),
      outKbps: kbps(outbound?.bytesSent, previous?.bytesOut, elapsed),
      rttMs:
        pair?.currentRoundTripTime !== undefined
          ? Math.round(pair.currentRoundTripTime * 1000)
          : null,
      lossPercent: lossPercent(inbound, previous),
      route,
      jitterMs: inbound?.jitter === undefined ? null : Math.round(inbound.jitter * 1000),
      screenIn: readScreen(report, screenIn, before(screenIn, previous?.screenIn), elapsed),
      link: {
        inKbps: kbps(linkIn, previous?.linkIn, elapsed),
        outKbps: kbps(linkOut, previous?.linkOut, elapsed),
      },
    },
    sample: {
      at: now,
      bytesIn: inbound?.bytesReceived,
      bytesOut: outbound?.bytesSent,
      packetsIn: inbound?.packetsReceived,
      packetsLost: inbound?.packetsLost,
      linkIn,
      linkOut,
      screenIn,
    },
  };
}
