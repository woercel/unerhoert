import { TestBed } from '@angular/core/testing';
import { GATE_OFF_DB } from './audio/levels';
import { Settings } from './settings';
import { writeStored } from './storage';

describe('Settings', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('starts with a low voice threshold instead of sending all the time', () => {
    expect(TestBed.inject(Settings).activeGateDb()).toBe(-60);
  });

  it('keeps the threshold off for those who have it off', () => {
    writeStored('gateDb', GATE_OFF_DB);
    expect(TestBed.inject(Settings).activeGateDb()).toBeNull();
  });
});
