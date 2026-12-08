import { describe, it, expect } from 'vitest';
import { istNow, isOpenAt, isOvernight, nextOpening, closingTime } from './hours.js';

// 2026-11-25 is a Wednesday (day 3). IST = UTC + 5:30.
const ist = (hhmm, dateStr = '2026-11-25') => new Date(`${dateStr}T${hhmm}:00+05:30`);

describe('opening hours (IST)', () => {
  it('converts any instant to IST weekday and time', () => {
    expect(istNow(new Date('2026-11-24T20:00:00Z'))).toEqual({ day: 3, time: '01:30' });
  });

  it('handles normal daytime slots', () => {
    const hours = [{ day: 3, open: '09:00', close: '21:00' }];
    expect(isOpenAt(hours, ist('08:59'))).toBe(false);
    expect(isOpenAt(hours, ist('09:00'))).toBe(true);
    expect(isOpenAt(hours, ist('20:59'))).toBe(true);
    expect(isOpenAt(hours, ist('21:00'))).toBe(false);
  });

  it('handles slots past midnight and closed days', () => {
    const hours = [{ day: 3, open: '18:00', close: '01:00' }, { day: 4, closed: true }];
    expect(isOvernight(hours[0])).toBe(true);
    expect(isOpenAt(hours, ist('23:30'))).toBe(true);
    expect(isOpenAt(hours, ist('00:30', '2026-11-26'))).toBe(true); // Thursday early hours
    expect(isOpenAt(hours, ist('12:00', '2026-11-26'))).toBe(false);
  });

  it('returns null when no hours are listed', () => {
    expect(isOpenAt([], ist('10:00'))).toBeNull();
  });

  it('says when a closed place next opens, and when an open one closes', () => {
    const week = [1, 2, 3, 4, 5].map((day) => ({ day, open: '08:00', close: '20:00' })).concat([{ day: 6, closed: true }]);
    expect(nextOpening(week, ist('07:00'))).toEqual({ inDays: 0, day: 3, time: '08:00' }); // later today
    expect(nextOpening(week, ist('10:00'))).toBeNull(); // open now
    expect(closingTime(week, ist('10:00'))).toBe('20:00');
    expect(nextOpening(week, ist('21:00'))).toEqual({ inDays: 1, day: 4, time: '08:00' }); // tomorrow
    expect(nextOpening(week, ist('21:00', '2026-11-27'))).toEqual({ inDays: 3, day: 1, time: '08:00' }); // Friday night -> Monday
    expect(closingTime(week, ist('21:00'))).toBeNull();
    expect(nextOpening([], ist('10:00'))).toBeNull();
  });
});
