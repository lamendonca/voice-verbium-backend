describe('TranscriptionWorker — pure logic', () => {
  const calcMinutes = (seconds: number): number => (seconds > 0 ? Math.ceil(seconds / 60) : 1);
  const isGroup = (jid: string): boolean => jid.endsWith('@g.us');
  const isTooShort = (seconds: number): boolean => seconds > 0 && seconds < 5;
  const isTooLong = (seconds: number): boolean => seconds > 1800;

  describe('minute calculation (ceil seconds / 60, default 1 if unknown)', () => {
    it.each([
      [30, 1],
      [60, 1],
      [61, 2],
      [90, 2],
      [119, 2],
      [120, 2],
      [121, 3],
      [1800, 30],
      [0, 1],
    ])('%is → %i min', (seconds, expected) => {
      expect(calcMinutes(seconds)).toBe(expected);
    });
  });

  describe('group detection via @g.us suffix', () => {
    it.each([
      ['5511999999999@s.whatsapp.net', false],
      ['5521987654321@s.whatsapp.net', false],
      ['5511999999999@g.us', true],
      ['120363000000000000@g.us', true],
    ])('%s → isGroup=%s', (jid, expected) => {
      expect(isGroup(jid)).toBe(expected);
    });
  });

  describe('short audio skip (< 5 seconds, but 0 = unknown = do not skip)', () => {
    it.each([
      [0, false],
      [3, true],
      [4, true],
      [5, false],
      [6, false],
      [10, false],
    ])('%is → isTooShort=%s', (seconds, expected) => {
      expect(isTooShort(seconds)).toBe(expected);
    });
  });

  describe('too-long rejection (> 1800 seconds = 30 minutes)', () => {
    it.each([
      [1799, false],
      [1800, false],
      [1801, true],
      [3600, true],
    ])('%is → isTooLong=%s', (seconds, expected) => {
      expect(isTooLong(seconds)).toBe(expected);
    });
  });
});
