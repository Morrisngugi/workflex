'use client';

import { useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';

/**
 * Dynamic employee detail route
 * Redirects to the employees list page with the employee ID in query params
 * This allows the modal-based implementation to work while providing
 * a proper URL structure for SEO and bookmarking
 */
export default function EmployeeDetailPage() {
  const router = useRouter();
  const params = useParams();
  const employeeId = params?.id;

  useEffect(() => {
    if (employeeId) {
      // Redirect to employees list with the employee ID as a query parameter
      // This allows the modal-based UI to open the employee details
      router.push(`/dashboard/employees?viewId=${employeeId}`);
    }
  }, [employeeId, router]);

  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="text-center">
        <p className="text-gray-500">Loading employee details...</p>
      </div>
    </div>
  );
}
