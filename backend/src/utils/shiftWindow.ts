export interface ShiftWindow {
  start: string;
  end: string;
}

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
      if (currentMinutes < shift.startMinutes) {
        return false;
      }

      const nextShift = sortedShifts[index + 1];
      if (nextShift) {
        return currentMinutes < nextShift.startMinutes;
      }

      return true;
    })
    .map(({ startMinutes: _startMinutes, ...shift }) => shift);
};
