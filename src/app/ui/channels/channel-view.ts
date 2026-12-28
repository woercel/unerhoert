import { Peer } from '../../core/net/peers';

/** A channel as it is shown in the call. */
export type ChannelView = {
  id: string;
  name: string;
  /** The name someone gave it, empty if nobody did. */
  givenName: string;
  defaultName: string;
  members: Peer[];
  here: boolean;
  count: number;
  /** It can be renamed and deleted: all but the lobby. */
  editable: boolean;
};
