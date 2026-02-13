import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { AttendanceRecord } from './src/entity/AttendanceRecord';
import { User } from './src/entity/User';
import { Company } from './src/entity/Company';

const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || '5432'),
  username: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  entities: [User, Company, AttendanceRecord],
  synchronize: false,
  logging: false
});

async function checkDatabase() {
  try {
    await AppDataSource.initialize();
    console.log('Database connected');

    // Get Morris Ngugi's records (userId = 7)
    const records = await AppDataSource.getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .where('attendance.userId = :userId', { userId: 7 })
      .orderBy('attendance.timestamp_in', 'DESC')
      .limit(10)
      .getMany();

    console.log(`\n=== Found ${records.length} attendance records for user 7 (Morris Ngugi) ===\n`);
    
    records.forEach((record, idx) => {
      console.log(`Record ${idx + 1}:`);
      console.log(`  ID: ${record.id}`);
      console.log(`  Date In: ${record.timestamp_in?.toISOString()}`);
      console.log(`  Date Out: ${record.timestamp_out?.toISOString()}`);
      console.log(`  Status: ${record.status}`);
      console.log(`  Hours Late/Early: ${record.hoursLateOrEarly}`);
      console.log('');
    });

    // Also check the company info
    const user = await AppDataSource.getRepository(User).findOne({
      where: { id: 7 },
      relations: ['company']
    });

    console.log(`\n=== Company Info for Morris Ngugi ===`);
    console.log(`Company: ${user?.company?.name}`);
    console.log(`Working Hours: ${JSON.stringify(user?.company?.workingHours, null, 2)}`);

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await AppDataSource.destroy();
  }
}

checkDatabase();
