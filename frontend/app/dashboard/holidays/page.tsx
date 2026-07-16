"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { apiClient } from "@/lib/api";
import { Holiday } from "@/lib/types";

export default function HolidaysPage() {
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);

  useEffect(() => {
    loadHolidays();
  }, []);

  const loadHolidays = async () => {
    try {
      setLoading(true);
      const response: any = await apiClient.getHolidays();
      setHolidays(response.holidays || []);
    } catch (error) {
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteHoliday = async (id: number) => {
    if (!confirm("Are you sure you want to delete this holiday?")) return;

    try {
      await apiClient.deleteHoliday(id);
      await loadHolidays();
    } catch (error: any) {
      alert(error.message || "Failed to delete holiday");
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const isUpcoming = (dateString: string) => {
    const holidayDate = new Date(dateString);
    const today = new Date();
    return holidayDate >= today;
  };

  const upcomingHolidays = holidays.filter((h) => isUpcoming(h.date));
  const pastHolidays = holidays.filter((h) => !isUpcoming(h.date));

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-lg text-gray-600">Loading holidays...</div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-8 mt-8 flex flex-col gap-4 text-center md:grid md:grid-cols-3 md:items-center">
        <div></div>
        <div className="text-center">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold bg-gradient-to-r from-gray-900 via-[#9d6a0d] to-gray-900 bg-clip-text text-transparent">
            Holidays
          </h1>
          <p className="text-gray-600 mt-2 text-sm sm:text-base">Configure company holidays</p>
        </div>
        <div className="flex justify-center md:justify-end">
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 text-sm bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition-all duration-200 ease-in-out transform hover:scale-105 hover:shadow-lg flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add Holiday
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        <div className="bg-white rounded-lg shadow p-6">
          <div className="text-sm text-gray-600 mb-1">Upcoming Holidays</div>
          <div className="text-3xl font-bold text-[#e6b42b]">
            {upcomingHolidays.length}
          </div>
        </div>
        <div className="bg-white rounded-lg shadow p-6">
          <div className="text-sm text-gray-600 mb-1">Total Holidays</div>
          <div className="text-3xl font-bold text-gray-900">
            {holidays.length}
          </div>
        </div>
      </div>

      {/* Upcoming Holidays */}
      {upcomingHolidays.length > 0 && (
        <div className="mb-8">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">
            Upcoming Holidays
          </h2>
          <div className="bg-white rounded-lg shadow overflow-hidden">
            <div className="divide-y divide-gray-200">
              {upcomingHolidays.map((holiday) => (
                <div
                  key={holiday.id}
                  className="p-6 hover:bg-gray-50 flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center"
                >
                  <div>
                    <h3 className="text-lg font-medium text-gray-900">
                      {holiday.name}
                    </h3>
                    <p className="text-sm text-gray-600 mt-1">
                      {formatDate(holiday.date)}
                    </p>
                    {holiday.isRecurring && (
                      <span className="inline-flex items-center px-2 py-1 mt-2 text-xs font-medium text-blue-700 bg-blue-100 rounded-full">
                        Recurring
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => handleDeleteHoliday(holiday.id)}
                    className="text-red-600 hover:text-red-900 text-sm font-medium"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Past Holidays */}
      {pastHolidays.length > 0 && (
        <div>
          <h2 className="text-xl font-semibold text-gray-900 mb-4">
            Past Holidays
          </h2>
          <div className="bg-white rounded-lg shadow overflow-hidden">
            <div className="divide-y divide-gray-200">
              {pastHolidays.map((holiday) => (
                <div
                  key={holiday.id}
                  className="p-6 hover:bg-gray-50 flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center opacity-60"
                >
                  <div>
                    <h3 className="text-lg font-medium text-gray-900">
                      {holiday.name}
                    </h3>
                    <p className="text-sm text-gray-600 mt-1">
                      {formatDate(holiday.date)}
                    </p>
                    {holiday.isRecurring && (
                      <span className="inline-flex items-center px-2 py-1 mt-2 text-xs font-medium text-blue-700 bg-blue-100 rounded-full">
                        Recurring
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => handleDeleteHoliday(holiday.id)}
                    className="text-red-600 hover:text-red-900 text-sm font-medium"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {holidays.length === 0 && (
        <div className="bg-white rounded-lg shadow p-12 text-center">
          <p className="text-gray-500 mb-4">No holidays configured yet.</p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="text-[#e6b42b] hover:text-[#d4a229] font-medium"
          >
            Add your first holiday
          </button>
        </div>
      )}

      {/* Create Holiday Modal */}
      {showCreateModal && (
        <CreateHolidayModal
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            setShowCreateModal(false);
            loadHolidays();
          }}
        />
      )}
    </div>
  );
}

function CreateHolidayModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: () => void;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<{
    name: string;
    date: string;
    isRecurring: boolean;
  }>();

  const onSubmit = async (data: {
    name: string;
    date: string;
    isRecurring: boolean;
  }) => {
    try {
      await apiClient.createHoliday(data);
      onSuccess();
    } catch (error: any) {
      setError("root", {
        message: error.message || "Failed to create holiday",
      });
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg max-w-md w-full p-6">
        <h2 className="text-2xl font-bold text-gray-900 mb-6">
          Add New Holiday
        </h2>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Holiday Name
            </label>
            <input
              type="text"
              {...register("name", { required: "Name is required" })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
              placeholder="e.g., Independence Day"
            />
            {errors.name && (
              <p className="mt-1 text-sm text-red-600">{errors.name.message}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Date
            </label>
            <input
              type="date"
              {...register("date", { required: "Date is required" })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
            />
            {errors.date && (
              <p className="mt-1 text-sm text-red-600">{errors.date.message}</p>
            )}
          </div>

          <div className="flex items-center">
            <input
              type="checkbox"
              {...register("isRecurring")}
              className="h-4 w-4 text-[#e6b42b] focus:ring-[#e6b42b] border-gray-300 rounded"
            />
            <label className="ml-2 block text-sm text-gray-700">
              This holiday recurs annually
            </label>
          </div>

          {errors.root && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-sm text-red-600">{errors.root.message}</p>
            </div>
          )}

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 px-4 py-2 bg-[#e6b42b] hover:bg-[#d4a229] text-white rounded-lg font-medium disabled:opacity-50"
            >
              {isSubmitting ? "Adding..." : "Add Holiday"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
