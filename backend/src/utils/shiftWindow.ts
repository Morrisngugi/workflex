export interface ShiftWindow {
  start: string;
  end: string;
}

export const EARLY_OPEN_MINUTES = 3 * 60;

export const parseTimeToMinutes = (time: string): number => {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
};

export const getOpenShifts = (
  shifts: ShiftWindow[],
  currentDate: Date
): ShiftWindow[] => {
  const currentMinutes = currentDate.getHours() * 60 + currentDate.getMinutes();
  const sortedShifts = [...shifts]
    .map((shift) => ({
      ...shift,
      startMinutes: parseTimeToMinutes(shift.start),
    }))
    .sort((a, b) => a.startMinutes - b.startMinutes);

  return sortedShifts
    .filter((shift, index) => {
      const openAtMinutes = shift.startMinutes - EARLY_OPEN_MINUTES;
      const nextShift = sortedShifts[index + 1];
      const closesAtMinutes = nextShift ? nextShift.startMinutes : 24 * 60;

      return currentMinutes >= openAtMinutes && currentMinutes < closesAtMinutes;
    })
    .map(({ startMinutes: _startMinutes, ...shift }) => shift);
};
