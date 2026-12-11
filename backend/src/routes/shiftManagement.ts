import { Router, Request, Response } from 'express';
import { getConnection, getRepository, In } from 'typeorm';
import { authenticateJWT } from '../middleware/auth';
import { hasPermission, Permission } from '../middleware/permissions';
import { ShiftAssignmentHistory } from '../entity/ShiftAssignmentHistory';
import { AttendanceRecord } from '../entity/AttendanceRecord';
import { ShiftCategory } from '../entity/ShiftCategory';
import { User } from '../entity/User';
import { WorkShift } from '../entity/WorkShift';
import { isValidTime } from '../services/shiftAttendance';

const router = Router();
router.use(authenticateJWT);

const getManager = async (req: Request, res: Response): Promise<User | null> => {
  const manager = await getRepository(User).findOne({
    where: { id: (req as any).user.id }
  });
  if (!manager) {
    res.status(401).json({ message: 'Unauthorized' });
    return null;
  }
  if (!manager.isActive || !manager.companyId || !hasPermission(manager.role, Permission.MANAGE_SHIFTS)) {
    res.status(403).json({ message: 'Access denied. Shift management permission is required.' });
    return null;
  }
  return manager;
};

const parseId = (value: string): number | null => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

const validName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 100;

const validShiftFields = (data: {
  isFlexible: unknown;
  startTime: unknown;
  endTime: unknown;
  gracePeriodMinutes: unknown;
}): boolean => {
  if (typeof data.isFlexible !== 'boolean') return false;
  if (!Number.isInteger(data.gracePeriodMinutes) ||
      (data.gracePeriodMinutes as number) < 0 ||
      (data.gracePeriodMinutes as number) > 240) return false;
  if (data.isFlexible) {
    return data.startTime == null && data.endTime == null;
  }
  return isValidTime(data.startTime) &&
    isValidTime(data.endTime) &&
    data.startTime !== data.endTime;
};

router.get('/categories', async (req, res) => {
  try {
    const manager = await getManager(req, res);
    if (!manager) return;
    const categories = await getRepository(ShiftCategory).find({
      where: { companyId: manager.companyId },
      order: { name: 'ASC' }
    });
    const shifts = categories.length ? await getRepository(WorkShift).find({
      where: { categoryId: In(categories.map(category => category.id)) },
      order: { name: 'ASC' }
    }) : [];
    const actorIds = Array.from(new Set([
      ...categories.flatMap(category => [category.createdBy, category.updatedBy]),
      ...shifts.flatMap(shift => [shift.createdBy, shift.updatedBy])
    ].filter((id): id is number => typeof id === 'number')));
    const actors = actorIds.length ? await getRepository(User).findByIds(actorIds) : [];
    const actorNames = new Map(actors.map(actor => [actor.id, actor.name]));
    res.json({
      categories: categories.map(category => ({
        ...category,
        createdByName: category.createdBy ? actorNames.get(category.createdBy) || null : null,
        updatedByName: category.updatedBy ? actorNames.get(category.updatedBy) || null : null,
        shifts: shifts.filter(shift => shift.categoryId === category.id).map(shift => ({
          ...shift,
          createdByName: shift.createdBy ? actorNames.get(shift.createdBy) || null : null,
          updatedByName: shift.updatedBy ? actorNames.get(shift.updatedBy) || null : null
        }))
      }))
    });
  } catch (error) {
    console.error('Error fetching shift categories:', error);
    res.status(500).json({ message: 'Unable to load shift configuration.' });
  }
});

router.post('/categories', async (req, res) => {
  try {
    const manager = await getManager(req, res);
    if (!manager) return;
    const { name, description } = req.body;
    if (!validName(name) || (description != null && typeof description !== 'string')) {
      return res.status(400).json({ message: 'A category name of 1-100 characters is required.' });
    }
    const category = getRepository(ShiftCategory).create({
      name: name.trim(),
      description: typeof description === 'string' ? description.trim() || undefined : undefined,
      companyId: manager.companyId!,
      createdBy: manager.id,
      updatedBy: manager.id
    });
    await getRepository(ShiftCategory).save(category);
    res.status(201).json({ category: { ...category, shifts: [] } });
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ message: 'A shift category with that name already exists.' });
    }
    console.error('Error creating shift category:', error);
    res.status(500).json({ message: 'Unable to create shift category.' });
  }
});

router.patch('/categories/:id', async (req, res) => {
  try {
    const manager = await getManager(req, res);
    if (!manager) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'Invalid category identifier.' });
    const result = await getConnection().transaction(async transaction => {
      const category = await transaction.createQueryBuilder(ShiftCategory, 'category')
        .setLock('pessimistic_write')
        .where('category.id = :id AND category.companyId = :companyId', {
          id,
          companyId: manager.companyId
        })
        .getOne();
      if (!category) return { status: 404 as const };

      if (req.body.name !== undefined) {
        if (!validName(req.body.name)) return { status: 400 as const, message: 'Invalid category name.' };
        category.name = req.body.name.trim();
      }
      if (req.body.description !== undefined) {
        if (req.body.description !== null && typeof req.body.description !== 'string') {
          return { status: 400 as const, message: 'Invalid category description.' };
        }
        category.description = typeof req.body.description === 'string'
          ? req.body.description.trim() || undefined
          : undefined;
      }
      if (req.body.isActive !== undefined) {
        if (typeof req.body.isActive !== 'boolean') {
          return { status: 400 as const, message: 'Invalid active state.' };
        }
        if (!req.body.isActive) {
          const assignedCount = await transaction.getRepository(User).count({
            where: { companyId: manager.companyId, shiftCategoryId: category.id }
          });
          if (assignedCount > 0) return { status: 409 as const };
        }
        category.isActive = req.body.isActive;
      }
      category.updatedBy = manager.id;
      await transaction.getRepository(ShiftCategory).save(category);
      return { status: 200 as const, category };
    });
    if (result.status === 404) return res.status(404).json({ message: 'Shift category not found.' });
    if (result.status === 400) return res.status(400).json({ message: result.message });
    if (result.status === 409) {
      return res.status(409).json({ message: 'Reassign employees before deactivating this category.' });
    }
    res.json({ category: result.category });
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ message: 'A shift category with that name already exists.' });
    }
    console.error('Error updating shift category:', error);
    res.status(500).json({ message: 'Unable to update shift category.' });
  }
});

router.post('/categories/:categoryId/shifts', async (req, res) => {
  try {
    const manager = await getManager(req, res);
    if (!manager) return;
    const categoryId = parseId(req.params.categoryId);
    if (!categoryId) return res.status(400).json({ message: 'Invalid category identifier.' });
    const category = await getRepository(ShiftCategory).findOne({
      where: { id: categoryId, companyId: manager.companyId, isActive: true }
    });
    if (!category) return res.status(404).json({ message: 'Active shift category not found.' });

    const { name, startTime, endTime, isFlexible, gracePeriodMinutes } = req.body;
    if (!validName(name) || !validShiftFields({ isFlexible, startTime, endTime, gracePeriodMinutes })) {
      return res.status(400).json({
        message: 'Provide a valid name, schedule, and grace period (0-240 minutes). Flexible shifts must not have start or end times.'
      });
    }
    const shift = getRepository(WorkShift).create({
      categoryId,
      name: name.trim(),
      startTime: isFlexible ? undefined : startTime,
      endTime: isFlexible ? undefined : endTime,
      isFlexible,
      gracePeriodMinutes,
      createdBy: manager.id,
      updatedBy: manager.id
    });
    await getRepository(WorkShift).save(shift);
    res.status(201).json({ shift });
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ message: 'A shift with that name already exists in this category.' });
    }
    console.error('Error creating work shift:', error);
    res.status(500).json({ message: 'Unable to create work shift.' });
  }
});

router.patch('/shifts/:id', async (req, res) => {
  try {
    const manager = await getManager(req, res);
    if (!manager) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'Invalid shift identifier.' });
    const shiftRepo = getRepository(WorkShift);
    const shift = await shiftRepo.findOne({ where: { id }, relations: ['category'] });
    if (!shift || shift.category.companyId !== manager.companyId) {
      return res.status(404).json({ message: 'Shift not found.' });
    }
    const updated = {
      name: req.body.name === undefined ? shift.name : req.body.name,
      startTime: req.body.startTime === undefined ? shift.startTime : req.body.startTime,
      endTime: req.body.endTime === undefined ? shift.endTime : req.body.endTime,
      isFlexible: req.body.isFlexible === undefined ? shift.isFlexible : req.body.isFlexible,
      gracePeriodMinutes: req.body.gracePeriodMinutes === undefined
        ? shift.gracePeriodMinutes
        : req.body.gracePeriodMinutes
    };
    if (!validName(updated.name) || !validShiftFields(updated)) {
      return res.status(400).json({ message: 'Invalid shift name, schedule, or grace period.' });
    }
    if (req.body.isActive !== undefined && typeof req.body.isActive !== 'boolean') {
      return res.status(400).json({ message: 'Invalid active state.' });
    }
    shift.name = updated.name.trim();
    shift.startTime = updated.isFlexible ? undefined : updated.startTime as string;
    shift.endTime = updated.isFlexible ? undefined : updated.endTime as string;
    shift.isFlexible = updated.isFlexible;
    shift.gracePeriodMinutes = updated.gracePeriodMinutes as number;
    if (req.body.isActive !== undefined) shift.isActive = req.body.isActive;
    shift.updatedBy = manager.id;
    await shiftRepo.save(shift);
    res.json({ shift });
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ message: 'A shift with that name already exists in this category.' });
    }
    console.error('Error updating work shift:', error);
    res.status(500).json({ message: 'Unable to update shift.' });
  }
});

router.put('/employees/:employeeId/shift-category', async (req, res) => {
  try {
    const manager = await getManager(req, res);
    if (!manager) return;
    const employeeId = parseId(req.params.employeeId);
    const categoryId = parseId(String(req.body.categoryId));
    if (!employeeId || !categoryId) {
      return res.status(400).json({ message: 'Valid employee and category identifiers are required.' });
    }

    const result = await getConnection().transaction(async transaction => {
      const employee = await transaction.createQueryBuilder(User, 'employee')
        .setLock('pessimistic_write')
        .where('employee.id = :employeeId AND employee.companyId = :companyId', {
          employeeId,
          companyId: manager.companyId
        })
        .getOne();
      if (!employee || !employee.isActive) return { status: 404 as const };

      const activeSession = await transaction.getRepository(AttendanceRecord)
        .createQueryBuilder('attendance')
        .where('attendance.userId = :employeeId', { employeeId })
        .andWhere('attendance.timestamp_out IS NULL')
        .getOne();
      if (activeSession) return { status: 409 as const };

      const category = await transaction.createQueryBuilder(ShiftCategory, 'category')
        .setLock('pessimistic_write')
        .where('category.id = :categoryId AND category.companyId = :companyId AND category.isActive = true', {
          categoryId,
          companyId: manager.companyId
        })
        .getOne();
      if (!category) return { status: 400 as const };

      const previousCategoryId = employee.shiftCategoryId;
      if (previousCategoryId === category.id) return { status: 200 as const, category };
      const previousCategory = previousCategoryId
        ? await transaction.getRepository(ShiftCategory).findOne({
          where: { id: previousCategoryId, companyId: manager.companyId }
        })
        : null;

      employee.shiftCategoryId = category.id;
      await transaction.getRepository(User).save(employee);
      const history = transaction.getRepository(ShiftAssignmentHistory).create({
        companyId: manager.companyId!,
        employeeId: employee.id,
        previousCategoryId,
        previousCategoryName: previousCategory?.name,
        newCategoryId: category.id,
        newCategoryName: category.name,
        actorUserId: manager.id
      });
      await transaction.getRepository(ShiftAssignmentHistory).save(history);
      return { status: 200 as const, category };
    });

    if (result.status === 404) return res.status(404).json({ message: 'Active employee not found.' });
    if (result.status === 409) return res.status(409).json({ message: 'Employee must check out before changing shift category.' });
    if (result.status === 400) return res.status(400).json({ message: 'Select an active category in your company.' });
    res.json({ message: 'Employee shift category assigned.', category: result.category });
  } catch (error) {
    console.error('Error assigning employee shift category:', error);
    res.status(500).json({ message: 'Unable to update employee shift category.' });
  }
});

router.get('/employees/:employeeId/shift-category/history', async (req, res) => {
  try {
    const manager = await getManager(req, res);
    if (!manager) return;
    const employeeId = parseId(req.params.employeeId);
    if (!employeeId) return res.status(400).json({ message: 'Invalid employee identifier.' });
    const employee = await getRepository(User).findOne({
      where: { id: employeeId, companyId: manager.companyId }
    });
    if (!employee) return res.status(404).json({ message: 'Employee not found.' });
    const history = await getRepository(ShiftAssignmentHistory).find({
      where: { employeeId, companyId: manager.companyId },
      order: { createdAt: 'DESC' }
    });
    const actors = await getRepository(User).findByIds(
      Array.from(new Set(history.map(item => item.actorUserId)))
    );
    const actorNames = new Map(actors.map(actor => [actor.id, actor.name]));
    res.json({
      history: history.map(item => ({
        id: item.id,
        previousCategory: item.previousCategoryName || null,
        newCategory: item.newCategoryName,
        changedBy: actorNames.get(item.actorUserId) || 'Former user',
        changedAt: item.createdAt
      }))
    });
  } catch (error) {
    console.error('Error fetching shift assignment history:', error);
    res.status(500).json({ message: 'Unable to load assignment history.' });
  }
});

export default router;
