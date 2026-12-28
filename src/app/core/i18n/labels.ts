import { Channel, ChannelState, LOBBY, numbered } from '../channels/channel-state';
import { KeyLabels } from '../hotkey/key-binding';
import { Route } from '../net/stats/peer-stats';
import { I18n } from './language';

export const keyLabels = (i18n: I18n): KeyLabels => ({
  ctrl: i18n.text('key.ctrl'),
  alt: i18n.text('key.alt'),
  altGr: i18n.text('key.altGr'),
  shift: i18n.text('key.shift'),
  meta: i18n.text('key.meta'),
  space: i18n.text('key.space'),
  left: i18n.text('key.left'),
  right: i18n.text('key.right'),
  numpad: i18n.text('key.numpad'),
});

const ROUTE_KEYS: Record<Route, string> = {
  relay: 'stats.relay',
  direct: 'stats.direct',
  'direct-ipv6': 'stats.directIpv6',
};

export const routeLabel = (i18n: I18n, route: Route) => i18n.text(ROUTE_KEYS[route]);

/** What a channel is called as long as nobody gives it a name. */
export function defaultChannelName(i18n: I18n, channel: Channel | typeof LOBBY): string {
  return channel === LOBBY
    ? i18n.text('channel.lobby')
    : i18n.text('channel.numbered', { number: channel.number });
}

/** What a channel is called: the name someone gave it, or else its default name. */
export function channelName(i18n: I18n, state: ChannelState, id: string): string {
  const channel = numbered(state).find((c) => c.id === id) ?? LOBBY;
  return (channel !== LOBBY && channel.name?.text) || defaultChannelName(i18n, channel);
}
