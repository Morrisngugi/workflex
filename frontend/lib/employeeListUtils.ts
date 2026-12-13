export type EmployeeSortField = 'name' | 'id' | 'role' | 'department' | 'createdAt';

interface EmployeeListEntry {
  id: number;
  name?: string | null;
  email: string;
  role?: string | null;
  department?: string | null;
  createdAt?: string | null;
}

export const filterAndSortEmployees = <T extends EmployeeListEntry>(
  employees: T[],
  searchQuery: string,
  sortField: EmployeeSortField,
  ascending: boolean
): T[] => {
  const query = searchQuery.trim().toLocaleLowerCase();
  const filtered = employees.filter(employee =>
    !query ||
    (employee.name || '').toLocaleLowerCase().includes(query) ||
    employee.email.toLocaleLowerCase().includes(query) ||
    String(employee.id).includes(query)
  );

  return filtered.sort((left, right) => {
    let comparison: number;
    switch (sortField) {
      case 'id':
        comparison = left.id - right.id;
        break;
      case 'role':
        comparison = (left.role || '').localeCompare(right.role || '', undefined, {
          sensitivity: 'base',
          numeric: true
        });
        break;
      case 'department':
        comparison = (left.department || '').localeCompare(right.department || '', undefined, {
          sensitivity: 'base',
          numeric: true
        });
        break;
      case 'createdAt': {
        const leftDate = left.createdAt ? Date.parse(left.createdAt) : Number.NaN;
        const rightDate = right.createdAt ? Date.parse(right.createdAt) : Number.NaN;
        if (!Number.isFinite(leftDate) || !Number.isFinite(rightDate)) {
          if (!Number.isFinite(leftDate) && !Number.isFinite(rightDate)) return 0;
          return Number.isFinite(leftDate) ? -1 : 1;
        }
        comparison = leftDate - rightDate;
        break;
      }
      case 'name':
      default:
        comparison = (left.name || '').localeCompare(right.name || '', undefined, {
          sensitivity: 'base',
          numeric: true
        });
        break;
    }

    return ascending ? comparison : -comparison;
  });
};
