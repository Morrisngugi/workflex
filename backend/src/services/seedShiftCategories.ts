import { EntityManager, getRepository } from 'typeorm';
import { Company } from '../entity/Company';
import { ShiftCategory } from '../entity/ShiftCategory';
import { WorkShift } from '../entity/WorkShift';

export const DEFAULT_SHIFT_CATEGORIES = [
  {
    name: 'Technical Engineer',
    description: 'Flexible attendance for technical engineering work.',
    shifts: [
      { name: 'General/Flexible', startTime: null, endTime: null, isFlexible: true, gracePeriodMinutes: 0 }
    ]
  },
  {
    name: 'Customer Service',
    description: 'Customer service coverage shifts.',
    shifts: [
      { name: 'Day', startTime: '08:00', endTime: '17:00', isFlexible: false, gracePeriodMinutes: 10 },
      { name: 'Night', startTime: '17:00', endTime: '05:00', isFlexible: false, gracePeriodMinutes: 10 }
    ]
  },
  {
    name: 'Receptionist',
    description: 'Reception coverage shifts.',
    shifts: [
      { name: 'Day', startTime: '10:00', endTime: '17:00', isFlexible: false, gracePeriodMinutes: 10 },
      { name: 'Evening', startTime: '17:00', endTime: '01:00', isFlexible: false, gracePeriodMinutes: 10 },
      { name: 'Early Morning', startTime: '01:00', endTime: '10:00', isFlexible: false, gracePeriodMinutes: 10 }
    ]
  }
];

export async function seedDefaultShiftCategories(companyId: number, manager?: EntityManager): Promise<void> {
  const categoryRepo = manager ? manager.getRepository(ShiftCategory) : getRepository(ShiftCategory);
  const shiftRepo = manager ? manager.getRepository(WorkShift) : getRepository(WorkShift);

  for (const defaults of DEFAULT_SHIFT_CATEGORIES) {
    await categoryRepo.createQueryBuilder()
      .insert()
      .values({
        companyId,
        name: defaults.name,
        description: defaults.description
      })
      .orIgnore()
      .execute();
    const category = await categoryRepo.findOne({ where: { companyId, name: defaults.name } });
    if (!category) throw new Error(`Unable to seed shift category "${defaults.name}" for company ${companyId}.`);

    const existingShifts = await shiftRepo.find({ where: { categoryId: category.id } });
    const missingShifts = defaults.shifts
      .filter(defaultShift => !existingShifts.some(shift => shift.name === defaultShift.name))
      .map(defaultShift => ({
        categoryId: category!.id,
        name: defaultShift.name,
        startTime: defaultShift.startTime || undefined,
        endTime: defaultShift.endTime || undefined,
        isFlexible: defaultShift.isFlexible,
        gracePeriodMinutes: defaultShift.gracePeriodMinutes
      }));
    if (missingShifts.length) {
      await shiftRepo.createQueryBuilder()
        .insert()
        .values(missingShifts)
        .orIgnore()
        .execute();
    }
  }
}

export async function seedMissingShiftCategories(): Promise<void> {
  const companies = await getRepository(Company).find();
  for (const company of companies) {
    await seedDefaultShiftCategories(company.id);
  }
}
