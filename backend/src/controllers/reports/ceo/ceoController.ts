import { Request, Response } from 'express';
import { getRepository, In } from 'typeorm';
import { User } from '../../../entity/User';
import { AttendanceRecord } from '../../../entity/AttendanceRecord';
import { PayrollRun } from '../../../entity/PayrollRun';
import { Between } from 'typeorm';
import {
  countUniqueEmployeesPerBusinessDate,
  getNairobiBusinessDate
} from '../../../services/shiftAttendance';

// Extend Express Request type to include user
interface AuthRequest extends Request {
  user?: { companyId: number };
}

// Helper to get last N months labels
function getLastNMonths(n: number) {
  const months = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.toLocaleString('default', { month: 'short' })} ${d.getFullYear()}`);
  }
  return months;
}

export async function getCEOOverview(req: AuthRequest, res: Response) {
  let companyId: number | undefined;
  if (req.user?.companyId) {
    companyId = req.user.companyId;
  } else if (req.query.companyId) {
    companyId = parseInt(req.query.companyId as string, 10);
  }
  if (!companyId || isNaN(companyId)) {
    return res.status(400).json({ error: "No companyId found in user context or query" });
  }
  // Attendance breakdown for today
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayBusinessDate = getNairobiBusinessDate(new Date());
  const users = await getRepository(User).find({ where: { companyId, isActive: true } });
  const attendanceRecords = await getRepository(AttendanceRecord)
    .createQueryBuilder('attendance')
    .innerJoinAndSelect('attendance.user', 'user')
    .where('user.companyId = :companyId AND user.isActive = :isActive', {
      companyId,
      isActive: true
    })
    .andWhere(
      '(attendance.attendanceBusinessDate = :businessDate OR (attendance.attendanceBusinessDate IS NULL AND DATE(attendance.timestamp_in) = :businessDate))',
      { businessDate: todayBusinessDate }
    )
    .getMany();
  const countsByBusinessDate = countUniqueEmployeesPerBusinessDate(attendanceRecords.map(record => ({
    employeeId: record.user.id,
    attendanceBusinessDate: record.attendanceBusinessDate,
    timestamp_in: record.timestamp_in
  })));
  const present = countsByBusinessDate[todayBusinessDate] || 0;
  const onLeave = 0; // Add leave logic if available
  const absent = Math.max(0, users.length - present - onLeave);

  // Payroll trend (last 6 months)
  const months = getLastNMonths(6);
  const payrollTrend = [];
  for (let i = 0; i < months.length; i++) {
    const start = new Date(today.getFullYear(), today.getMonth() - (months.length - 1 - i), 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0, 23, 59, 59, 999);
    const runs = await getRepository(PayrollRun).find({
      where: {
        companyId,
        createdAt: Between(start, end),
      },
    });
    const payroll = runs.reduce((sum, r) => sum + (Number(r.totalNet) || 0), 0);
    payrollTrend.push({ month: months[i], payroll });
  }

  // Headcount trend (last 6 months)
  const headcountTrend = [];
  for (let i = 0; i < months.length; i++) {
    // End of the month
    const endOfMonth = new Date(today.getFullYear(), today.getMonth() - (months.length - 1 - i) + 1, 0, 23, 59, 59, 999);
    // Count all users who were created on or before the end of the month and are active
    const count = await getRepository(User).count({
      where: {
        companyId,
        isActive: true,
        createdAt: In([null]) // placeholder, will be replaced below
      },
    });
    // TypeORM doesn't support LTE in count's where, so use queryBuilder
    const qb = getRepository(User).createQueryBuilder('user');
    qb.where('user.companyId = :companyId', { companyId })
      .andWhere('user.isActive = :isActive', { isActive: true })
      .andWhere('user.createdAt <= :endOfMonth', { endOfMonth });
    const realCount = await qb.getCount();
    headcountTrend.push({ month: months[i], headcount: realCount });
  }

  res.json({
    present,
    absent,
    onLeave,
    payrollTrend,
    headcountTrend,
  });
}
