/** The servers Trystero uses, so that the check asks for exactly what a real connection needs. */
const STUN_URLS = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
const GATHER_TIMEOUT_MS = 10_000;

/**
 * Whether the browser refuses direct connections. VPN extensions set Chrome to send WebRTC
 * through their proxy only, and a proxy does not carry UDP: the browser then offers not a single
 * address, so we find the others through the relays, but no connection ever comes up.
 *
 * Null if it cannot tell, for example without a network, where there are no addresses either.
 */
export async function directConnectionsBlocked(): Promise<boolean | null> {
  if (navigator.onLine === false) return null;
  let connection: RTCPeerConnection | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const probe = new RTCPeerConnection({ iceServers: [{ urls: STUN_URLS }] });
    connection = probe;
    const result = new Promise<boolean | null>((resolve) => {
      timer = setTimeout(() => resolve(null), GATHER_TIMEOUT_MS);
      probe.addEventListener('icecandidate', ({ candidate }) => {
        // One address is enough; whether it reaches the others is a different question.
        if (candidate?.protocol === 'udp') resolve(false);
      });
      probe.addEventListener('icegatheringstatechange', () => {
        if (probe.iceGatheringState === 'complete')
          resolve(navigator.onLine === false ? null : true);
      });
    });
    probe.createDataChannel('probe');
    await probe.setLocalDescription();
    return await result;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    connection?.close();
  }
}
