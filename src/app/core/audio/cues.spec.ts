import { playCue } from './cues';

function fakeContext() {
  const frequencies: number[] = [];
  const node = () => ({ connect: (target: unknown) => target, disconnect: () => undefined });
  const context = {
    currentTime: 0,
    destination: {},
    createOscillator: () => {
      const oscillator = {
        ...node(),
        type: '',
        frequency: {
          set value(v: number) {
            frequencies.push(v);
          },
        },
        start: () => undefined,
        stop: () => undefined,
        onended: null,
      };
      return oscillator;
    },
    createGain: () => ({
      ...node(),
      gain: {
        setValueAtTime: () => undefined,
        linearRampToValueAtTime: () => undefined,
        exponentialRampToValueAtTime: () => undefined,
      },
    }),
  };
  return { context: context as unknown as BaseAudioContext, frequencies };
}

describe('playCue', () => {
  it('rises for a join and falls for a leave', () => {
    const join = fakeContext();
    playCue(join.context, 'join');
    expect(join.frequencies[0]).toBeLessThan(join.frequencies[1]);

    const leave = fakeContext();
    playCue(leave.context, 'leave');
    expect(leave.frequencies[0]).toBeGreaterThan(leave.frequencies[1]);
  });

  it('plays a single note for a message', () => {
    const { context, frequencies } = fakeContext();
    playCue(context, 'message');
    expect(frequencies).toHaveLength(1);
  });

  it('returns when the chime has ended', () => {
    const { context } = fakeContext();
    const end = playCue(context, 'leave');
    expect(end).toBeGreaterThan(0.3);
    expect(end).toBeLessThan(0.5);
  });
});
