import { getRepository } from 'typeorm';
import { Holiday } from '../entity/Holiday';

const kenyanHolidays = [
  { name: "New Year's Day", date: '01-01', isRecurring: true },
  { name: "Good Friday", date: '2026-04-03', isRecurring: false }, // Changes yearly
  { name: "Easter Monday", date: '2026-04-06', isRecurring: false }, // Changes yearly
  { name: "Labour Day", date: '05-01', isRecurring: true },
  { name: "Madaraka Day", date: '06-01', isRecurring: true },
  { name: "Eid ul-Fitr", date: '2026-03-31', isRecurring: false }, // Islamic calendar
  { name: "Eid ul-Adha", date: '2026-06-07', isRecurring: false }, // Islamic calendar
  { name: "Mashujaa Day", date: '10-20', isRecurring: true },
  { name: "Jamhuri Day", date: '12-12', isRecurring: true },
  { name: "Christmas Day", date: '12-25', isRecurring: true },
  { name: "Boxing Day", date: '12-26', isRecurring: true }
];

export async function seedDefaultHolidays() {
  const holidayRepo = getRepository(Holiday);
  
  for (const holiday of kenyanHolidays) {
    const exists = await holidayRepo.findOne({ 
      where: { name: holiday.name, isDefault: true } 
    });
    
    if (!exists) {
      const newHoliday = holidayRepo.create({
        name: holiday.name,
        date: holiday.date,
        isRecurring: holiday.isRecurring,
        isDefault: true,
        companyId: undefined
      });
      await holidayRepo.save(newHoliday);
    }
  }
  
  console.log('✅ Default Kenyan holidays seeded');
}
