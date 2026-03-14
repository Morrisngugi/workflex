"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { apiClient, getLogoUrl, getImageBaseUrl } from "@/lib/api";
import { User, Company, ClockInLocation } from "@/lib/types";
import ClockInLocationManager from "@/components/ClockInLocationManager";

// Company type now imported from @/lib/types

interface CompanyForm {
  name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  registrationNumber: string;
  kraPin?: string;
  industry: string;
  website: string;
  businessType?: string;
  incorporationDate?: string;
  numberOfEmployees?: number;
  workingDays?: string;
  workingHours?: string;
  // Remove single-location fields
}

export default function CompanyInfoPage() {
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    reset,
    watch,
  } = useForm<CompanyForm>();

  useEffect(() => {
    const userStr = typeof window !== "undefined" ? localStorage.getItem("user") : null;
    if (userStr) {
      setUser(JSON.parse(userStr));
    }
    loadCompany();
  }, []);

  const loadCompany = async () => {
    try {
      setLoading(true);
      const userStr = localStorage.getItem("user");
      if (!userStr) return;
      
      const userData = JSON.parse(userStr);
      let response, data;
      if (userData.role === 'hr_manager') {
        response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/hr/company`, {
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          }
        });
        data = await response.json();
        data = data.company || data;
      } else {
        response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/admin/companies/${userData.companyId}`, {
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          }
        });
        data = await response.json();
      }
      setCompany(data);
      // Set form values
      setValue("name", data.name || "");
      setValue("email", data.email || "");
      setValue("phone", data.phone || "");
      setValue("address", data.address || "");
      setValue("city", data.city || "");
      setValue("postalCode", data.postalCode || "");
      setValue("registrationNumber", data.registrationNumber || "");
      setValue("kraPin", data.kraPin || "");
      setValue("industry", data.industry || "");
      setValue("website", data.website || "");
      setValue("businessType", data.businessType || "");
      setValue("incorporationDate", data.incorporationDate ? data.incorporationDate.split('T')[0] : "");
      setValue("numberOfEmployees", data.numberOfEmployees || 0);
      setValue("workingDays", data.workingDays || "");
      setValue("workingHours", data.workingHours || "");
      // Remove single-location fields
    } catch (error) {
    } finally {
      setLoading(false);
    }
  };

  // Multi-location save handler
  const onUpdateLocations = async (locations: ClockInLocation[]) => {
    if (!company) return;
    try {
      setSaving(true);
      let response;
      const payload = { clockInLocations: locations };
      if (user && user.role === 'hr_manager') {
        response = await fetch(`${getImageBaseUrl()}/api/hr/company`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          },
          body: JSON.stringify(payload)
        });
      } else {
        response = await fetch(`${getImageBaseUrl()}/api/admin/companies/${company.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          },
          body: JSON.stringify(payload)
        });
      }
      if (!response.ok) {
        throw new Error('Failed to update company');
      }
      const updatedCompany = await response.json();
      setCompany(updatedCompany.company || updatedCompany);
      alert("Clock-in locations updated successfully!");
    } catch (error) {
      alert("Failed to update locations. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !company) return;
    
    try {
      setUploadingLogo(true);
      const formData = new FormData();
      formData.append("logo", file);

      const response = await fetch(`${getImageBaseUrl()}/api/hr/company/logo`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: formData
      });

      if (!response.ok) {
        throw new Error('Failed to upload logo');
      }

      const result = await response.json();
      // Optionally update company logo in state
      setCompany((prev) => prev ? { ...prev, logo: result.logoUrl } : prev);
      alert("Logo uploaded successfully!");
    } catch (error) {
      alert("Failed to upload logo. Please try again.");
    } finally {
      setUploadingLogo(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#f8f9fa] to-[#e9ecef] flex items-center justify-center">
        <div className="text-lg font-medium text-gray-600">Loading company information...</div>
      </div>
    );
  }

  if (!company) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#f8f9fa] to-[#e9ecef] flex items-center justify-center">
        <div className="text-lg font-medium text-gray-600">Company not found</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#f8f9fa] to-[#e9ecef] p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Company Information</h1>
            <p className="text-gray-600 mt-1">Manage your company details and branding</p>
          </div>
          <div className="flex gap-3">
            {isEditMode ? (
              <>
                <button
                  onClick={() => {
                    setIsEditMode(false);
                    reset();
                  }}
                  className="px-6 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
                {/* Save button for company details can be re-added if needed, but location save is now handled by ClockInLocationManager */}
              </>
            ) : (
              <button
                onClick={() => setIsEditMode(true)}
                className="px-6 py-2.5 bg-gradient-to-r from-[#f4c430] to-[#e6b42b] text-gray-900 font-semibold rounded-lg hover:shadow-lg transition-all"
              >
                ✏️ Edit Information
              </button>
            )}
          </div>
        </div>

        <div className="space-y-6">
          {/* Status Card */}
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-1">Company Status</h3>
                <p className="text-sm text-gray-600">Current operational status</p>
              </div>
              <div className={`px-4 py-2 rounded-full font-semibold ${
                company.isActive 
                  ? 'bg-green-100 text-green-800' 
                  : 'bg-red-100 text-red-800'
              }`}>
                {company.isActive ? '✓ Active' : '✗ Inactive'}
              </div>
            </div>
          </div>

          {/* Logo Card */}
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-1">🏢 Company Logo</h3>
                <p className="text-sm text-gray-600">Upload your company logo (max 2MB)</p>
              </div>
              <label className="cursor-pointer px-4 py-2 bg-gradient-to-r from-[#f4c430] to-[#e6b42b] text-gray-900 font-semibold rounded-lg hover:shadow-lg transition-all">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                  disabled={uploadingLogo}
                />
                {uploadingLogo ? "Uploading..." : company.logo ? "Change Logo" : "Upload Logo"}
              </label>
            </div>
            {company.logo && (
              <div className="mt-4 flex justify-center">
                <img
                  src={getLogoUrl(company.logo)}
                  alt="Company Logo"
                  className="max-h-32 object-contain rounded-lg border border-gray-200"
                />
              </div>
            )}
          </div>

          {/* Company Details Card */}
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 bg-gradient-to-br from-[#f4c430] to-[#e6b42b] rounded-lg flex items-center justify-center text-2xl">
                📋
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Company Details</h3>
                <p className="text-sm text-gray-600">Basic information about your company</p>
              </div>
            </div>

            <form className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Allowed Clock-In Locations
                  </label>
                  <ClockInLocationManager
                    locations={company.clockInLocations || []}
                    onAdd={loc => {
                      const newLocs = [...(company.clockInLocations || [])];
                      newLocs.push({ ...loc, id: Date.now() });
                      setCompany({ ...company, clockInLocations: newLocs });
                      onUpdateLocations(newLocs);
                    }}
                    onDelete={id => {
                      const newLocs = (company.clockInLocations || []).filter(l => l.id !== id);
                      setCompany({ ...company, clockInLocations: newLocs });
                      onUpdateLocations(newLocs);
                    }}
                    onToggle={(id, enabled) => {
                      const newLocs = (company.clockInLocations || []).map(l => l.id === id ? { ...l, enabled } : l);
                      setCompany({ ...company, clockInLocations: newLocs });
                      onUpdateLocations(newLocs);
                    }}
                  />
                </div>
                {/* Radius input removed; now managed per-location in ClockInLocationManager */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Company Name *
                  </label>
                  {isEditMode ? (
                    <input
                      {...register("name", { required: true })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.name}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Registration Number
                  </label>
                  {isEditMode ? (
                    <input
                      {...register("registrationNumber")}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.registrationNumber || "N/A"}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    KRA PIN
                  </label>
                  {isEditMode ? (
                    <input
                      {...register("kraPin")}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.kraPin || "N/A"}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Email
                  </label>
                  {isEditMode ? (
                    <input
                      type="email"
                      {...register("email")}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.email || "N/A"}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Phone
                  </label>
                  {isEditMode ? (
                    <input
                      {...register("phone")}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.phone || "N/A"}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Industry
                  </label>
                  {isEditMode ? (
                    <input
                      {...register("industry")}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.industry || "N/A"}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Website
                  </label>
                  {isEditMode ? (
                    <input
                      {...register("website")}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.website || "N/A"}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Business Type
                  </label>
                  {isEditMode ? (
                    <input
                      {...register("businessType")}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.businessType || "N/A"}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Incorporation Date
                  </label>
                  {isEditMode ? (
                    <input
                      type="date"
                      {...register("incorporationDate")}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.incorporationDate ? new Date(company.incorporationDate).toLocaleDateString() : "N/A"}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Number of Employees
                  </label>
                  {isEditMode ? (
                    <input
                      type="number"
                      {...register("numberOfEmployees")}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.numberOfEmployees || "N/A"}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Working Days
                  </label>
                  {isEditMode ? (
                    <input
                      {...register("workingDays")}
                      placeholder="e.g., Monday-Friday"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.workingDays || "N/A"}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Working Hours
                  </label>
                  {isEditMode ? (
                    <input
                      {...register("workingHours")}
                      placeholder="e.g., 8:00 AM - 5:00 PM"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">
                      {typeof company.workingHours === 'string' ? company.workingHours :
                        company.workingHours
                          ? Object.entries(company.workingHours)
                              .filter(([day, sched]) => sched && sched.enabled)
                              .map(([day, sched]) => `${day.charAt(0).toUpperCase() + day.slice(1)}: ${sched.start} - ${sched.end}`)
                              .join(', ')
                          : "N/A"}
                    </p>
                  )}
                </div>

                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Address
                  </label>
                  {isEditMode ? (
                    <input
                      {...register("address")}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.address || "N/A"}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    City
                  </label>
                  {isEditMode ? (
                    <input
                      {...register("city")}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.city || "N/A"}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Postal Code
                  </label>
                  {isEditMode ? (
                    <input
                      {...register("postalCode")}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                    />
                  ) : (
                    <p className="text-gray-900 py-2">{company.postalCode || "N/A"}</p>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
