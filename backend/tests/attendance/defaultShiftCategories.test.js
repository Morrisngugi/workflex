const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_SHIFT_CATEGORIES } = require('../../dist/services/seedShiftCategories');

test('default shift categories match the required company presets', () => {
  const categories = new Map(DEFAULT_SHIFT_CATEGORIES.map(category => [category.name, category]));

  assert.deepEqual([...categories.keys()].sort(), [
    'Customer Service',
    'Receptionist',
    'Technical Engineer'
  ]);
  assert.deepEqual(
    categories.get('Customer Service').shifts.map(({ name, startTime, endTime }) => [name, startTime, endTime]),
    [
      ['Day', '08:00', '17:00'],
      ['Night', '17:00', '05:00']
    ]
  );
  assert.deepEqual(
    categories.get('Receptionist').shifts.map(({ name, startTime, endTime }) => [name, startTime, endTime]),
    [
      ['Day', '10:00', '17:00'],
      ['Evening', '17:00', '01:00'],
      ['Early Morning', '01:00', '10:00']
    ]
  );
  assert.deepEqual(categories.get('Technical Engineer').shifts, [{
    name: 'General/Flexible',
    startTime: null,
    endTime: null,
    isFlexible: true,
    gracePeriodMinutes: 0
  }]);
});
