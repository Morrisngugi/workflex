"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
const MapboxPicker = dynamic(() => import("../company-info/MapboxPicker"), { ssr: false });
import { useForm } from "react-hook-form";
import { apiClient, getProfileImageUrl } from "@/lib/api";
import { User, Holiday } from "@/lib/types";

interface PasswordFormData {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

interface ProfileFormData {
  email: string;
  name: string;
}

interface LeavePolicy {
  id: number;
  leaveType: string;
  daysPerYear: number;
  description: string;
  isActive: boolean;
  accrualPeriod: string;
  isCarryoverAllowed: boolean;
  maxCarryoverDays: number;
  requiresApproval: boolean;
  canRequestPartial: boolean;
}

interface DayWorkingHours {
  start: string;
  end: string;
  enabled: boolean;
}

export default function SettingsPage() {
  const [user, setUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<"profile" | "password" | "company" | "working-hours" | "clock-in-location" | "holidays" | "leave-policies">("profile");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  
  // Profile Picture Upload
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [profileImage, setProfileImage] = useState<File | null>(null);

  // Profile and Password Management
  const {
    register: registerPassword,
    handleSubmit: handlePasswordSubmit,
    formState: { errors: passwordErrors },
    reset: resetPassword,
    watch,
  } = useForm<PasswordFormData>();

  const {
    register: registerProfile,
    handleSubmit: handleProfileSubmit,
    formState: { errors: profileErrors },
    setValue,
  } = useForm<ProfileFormData>();

  // Company Info
  const [company, setCompany] = useState<any>(null);
  const [companyForm, setCompanyForm] = useState<any>(null);
  const [companyLoading, setCompanyLoading] = useState(false);

  // Working Hours
  const [workingHours, setWorkingHours] = useState<Record<string, DayWorkingHours>>({
    monday: { start: '09:00', end: '17:00', enabled: true },
    tuesday: { start: '09:00', end: '17:00', enabled: true },
    wednesday: { start: '09:00', end: '17:00', enabled: true },
    thursday: { start: '09:00', end: '17:00', enabled: true },
    friday: { start: '09:00', end: '17:00', enabled: true },
    saturday: { start: '09:00', end: '13:00', enabled: false },
    sunday: { start: '09:00', end: '17:00', enabled: false },
  });
  const [whLoading, setWhLoading] = useState(false);
  const [whEditing, setWhEditing] = useState(false);
  const daysOfWeek = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

  // Clock-In Location
  const [clockInLocation, setClockInLocation] = useState<{ latitude: number | null; longitude: number | null; radiusMeters: number }>({
    latitude: null,
    longitude: null,
    radiusMeters: 100
  });
  const [cilLoading, setCilLoading] = useState(false);
  const [cilEditing, setCilEditing] = useState(false);

  // Holidays
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [holidaysLoading, setHolidaysLoading] = useState(false);
  const [showCreateHolidayModal, setShowCreateHolidayModal] = useState(false);
  const [newHoliday, setNewHoliday] = useState({ name: '', date: '' });

  // Leave Policies
  const [leavePolicies, setLeavePolicies] = useState<LeavePolicy[]>([]);
  const [policiesLoading, setPoliciesLoading] = useState(false);
  const [showCreatePolicyModal, setShowCreatePolicyModal] = useState(false);
  const [newPolicy, setNewPolicy] = useState({
    leaveType: '',
    daysPerYear: 0,
    description: '',
    accrualPeriod: 'calendar_year',
    isCarryoverAllowed: false,
    maxCarryoverDays: 0,
    requiresApproval: true,
    canRequestPartial: false,
  });

  useEffect(() => {
    const userStr = typeof window !== "undefined" ? localStorage.getItem("user") : null;
    if (userStr) {
      const userData = JSON.parse(userStr);
      setUser(userData);
      setValue("email", userData.email);
      setValue("name", userData.name || '');
      // Load profile image if available
      if (userData.profileImageUrl) {
        setPreviewImage(getProfileImageUrl(userData.profileImageUrl));
      }
    }
  }, [setValue]);

  // Load all data based on tab
  useEffect(() => {
    if (activeTab === "company") loadCompany();
    else if (activeTab === "working-hours") loadWorkingHours();
    else if (activeTab === "clock-in-location") loadClockInLocation();
    else if (activeTab === "holidays") loadHolidays();
    else if (activeTab === "leave-policies") loadLeavePolicies();
  }, [activeTab]);

  // Profile and Password Handlers
  const onPasswordSubmit = async (data: PasswordFormData) => {
    if (data.newPassword !== data.confirmPassword) {
      setError("New passwords do not match");
      return;
    }

    setLoading(true);
    setError("");
    setSuccess("");

    try {
      if (!user) throw new Error("User not loaded");
      await apiClient.changePassword(
        {
          oldPassword: data.currentPassword,
          newPassword: data.newPassword,
        },
        user.role
      );
      setSuccess("Password updated successfully!");
      resetPassword();
    } catch (err: any) {
      setError(err.message || "Failed to update password");
    } finally {
      setLoading(false);
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Validate file size (5MB)
      if (file.size > 5 * 1024 * 1024) {
        setError("Image size must be less than 5MB");
        return;
      }
      
      // Validate file type
      if (!file.type.match(/image\/(jpeg|jpg|png|gif)/)) {
        setError("Only image files are allowed (JPEG, PNG, GIF)");
        return;
      }

      setProfileImage(file);
      setError(""); // Clear any previous errors
      // Create preview
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreviewImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const onProfileSubmit = async (data: ProfileFormData) => {
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      if (!user) throw new Error("User not loaded");
      
      // Use the image upload endpoint if an image was selected
      if (profileImage) {
        const response = await apiClient.updateEmployeeProfileWithImage({
          name: data.name,
          email: data.email,
          profileImage: profileImage
        });
        setSuccess("Profile updated successfully!");
        const updatedUser = response.user;
        if (updatedUser && updatedUser.profileImageUrl) {
          setPreviewImage(getProfileImageUrl(updatedUser.profileImageUrl));
        }
        setProfileImage(null); // Clear the selected file
        
        // Update localStorage
        if (typeof window !== "undefined") {
          const userStr = localStorage.getItem("user");
          if (userStr) {
            const userData = JSON.parse(userStr);
            userData.email = data.email;
            userData.name = data.name;
            if (updatedUser.profileImageUrl) {
              userData.profileImageUrl = updatedUser.profileImageUrl;
            }
            localStorage.setItem("user", JSON.stringify(userData));
            setUser(userData);
          }
        }
      } else {
        // No image, just update profile data
        await apiClient.updateProfile(data, user.role);
        setSuccess("Profile updated successfully!");
        if (typeof window !== "undefined") {
          const userStr = localStorage.getItem("user");
          if (userStr) {
            const userData = JSON.parse(userStr);
            userData.email = data.email;
            userData.name = data.name;
            localStorage.setItem("user", JSON.stringify(userData));
            setUser(userData);
          }
        }
      }
    } catch (err: any) {
      setError(err.message || "Failed to update profile");
    } finally {
      setLoading(false);
    }
  };

  // Company Info Handlers
  const loadCompany = async () => {
    try {
      setCompanyLoading(true);
      const response = await apiClient.getCompanyInfo();
      setCompany(response.company);
      setCompanyForm(response.company);
    } catch (err: any) {
      setError(err.message || "Failed to load company info");
    } finally {
      setCompanyLoading(false);
    }
  };

  const saveCompanyInfo = async () => {
    try {
      setCompanyLoading(true);
      setError("");
      setSuccess("");
      const { kraPin, ...updateData } = companyForm;
      await apiClient.updateCompanyInfo(updateData);
      setSuccess("Company information updated successfully!");
      setCompany(companyForm);
    } catch (err: any) {
      setError(err.message || "Failed to update company info");
    } finally {
      setCompanyLoading(false);
    }
  };

  // Working Hours Handlers
  const loadWorkingHours = async () => {
    try {
      setWhLoading(true);
      const response = await apiClient.getCompanyInfo();
      if (response.company.workingHours) {
        setWorkingHours(response.company.workingHours);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load working hours");
    } finally {
      setWhLoading(false);
    }
  };

  const saveWorkingHours = async () => {
    try {
      setWhLoading(true);
      setError("");
      setSuccess("");
      
      // Build workingDays array from enabled days
      const workingDays = daysOfWeek
        .filter(day => workingHours[day]?.enabled)
        .map(day => day.charAt(0).toUpperCase() + day.slice(1)); // Capitalize: monday -> Monday
      
      await apiClient.updateWorkingHours(workingHours, workingDays);
      setSuccess("Working hours updated successfully!");
      setWhEditing(false);
    } catch (err: any) {
      setError(err.message || "Failed to update working hours");
    } finally {
      setWhLoading(false);
    }
  };

  // Clock-In Location Handlers
  const loadClockInLocation = async () => {
    try {
      setCilLoading(true);
      const response = await apiClient.getCompanyInfo();
      if (response.company.clockInLocation) {
        setClockInLocation({
          latitude: response.company.clockInLocation.latitude,
          longitude: response.company.clockInLocation.longitude,
          radiusMeters: response.company.clockInLocation.radiusMeters || 100
        });
      }
    } catch (err: any) {
      setError(err.message || "Failed to load clock-in location");
    } finally {
      setCilLoading(false);
    }
  };

  const saveClockInLocation = async () => {
    try {
      setCilLoading(true);
      setError("");
      setSuccess("");
      
      if (clockInLocation.latitude === null || clockInLocation.longitude === null) {
        setError("Please select a location on the map");
        setCilLoading(false);
        return;
      }
      
      await apiClient.updateCompany({
        clockInLocations: [
          {
            latitude: clockInLocation.latitude,
            longitude: clockInLocation.longitude,
            radiusMeters: clockInLocation.radiusMeters,
            enabled: true
          }
        ]
      });
      setSuccess("Clock-in location updated successfully!");
      setCilEditing(false);
    } catch (err: any) {
      setError(err.message || "Failed to update clock-in location");
    } finally {
      setCilLoading(false);
    }
  };

  // Holidays Handlers
  const loadHolidays = async () => {
    try {
      setHolidaysLoading(true);
      const response: any = await apiClient.getHolidays();
      setHolidays(response.holidays || []);
    } catch (err: any) {
      setError(err.message || "Failed to load holidays");
    } finally {
      setHolidaysLoading(false);
    }
  };

  const createHoliday = async () => {
    if (!newHoliday.name || !newHoliday.date) {
      setError("Please fill in all fields");
      return;
    }

    try {
      setHolidaysLoading(true);
      setError("");
      setSuccess("");
      await apiClient.createHoliday({
        name: newHoliday.name,
        date: new Date(newHoliday.date),
      });
      setSuccess("Holiday added successfully!");
      setNewHoliday({ name: '', date: '' });
      setShowCreateHolidayModal(false);
      await loadHolidays();
    } catch (err: any) {
      setError(err.message || "Failed to create holiday");
    } finally {
      setHolidaysLoading(false);
    }
  };

  const deleteHoliday = async (id: number) => {
    if (!confirm("Are you sure you want to delete this holiday?")) return;

    try {
      setError("");
      setSuccess("");
      await apiClient.deleteHoliday(id);
      setSuccess("Holiday deleted successfully!");
      await loadHolidays();
    } catch (err: any) {
      setError(err.message || "Failed to delete holiday");
    }
  };

  // Leave Policies Handlers
  const loadLeavePolicies = async () => {
    try {
      setPoliciesLoading(true);
      const response = await apiClient.getLeavePolices();
      setLeavePolicies(response);
    } catch (err: any) {
      setError(err.message || "Failed to load leave policies");
    } finally {
      setPoliciesLoading(false);
    }
  };

  const createLeavePolicy = async () => {
    if (!newPolicy.leaveType || newPolicy.daysPerYear <= 0) {
      setError("Please fill in all required fields");
      return;
    }

    try {
      setPoliciesLoading(true);
      setError("");
      setSuccess("");
      await apiClient.createLeavePolicy(newPolicy);
      setSuccess("Leave policy created successfully!");
      setNewPolicy({
        leaveType: '',
        daysPerYear: 0,
        description: '',
        accrualPeriod: 'calendar_year',
        isCarryoverAllowed: false,
        maxCarryoverDays: 0,
        requiresApproval: true,
        canRequestPartial: false,
      });
      setShowCreatePolicyModal(false);
      await loadLeavePolicies();
    } catch (err: any) {
      setError(err.message || "Failed to create leave policy");
    } finally {
      setPoliciesLoading(false);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const tabs = [
    { id: "profile", label: "👤 Profile" },
    { id: "password", label: "🔐 Password" },
    { id: "company", label: "🏢 Company Info" },
    { id: "working-hours", label: "🕐 Working Hours" },
    { id: "clock-in-location", label: "📍 Clock-In Location" },
    { id: "holidays", label: "🎉 Holidays" },
    { id: "leave-policies", label: "🏖️ Leave Policies" },
  ] as const;

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-[#ffe55c]/5 to-gray-100">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8 mt-8">
          <h1 className="text-3xl font-bold text-gray-900">Settings</h1>
          <p className="text-gray-600 mt-2">Manage your account and company settings</p>
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-xl shadow-lg overflow-hidden">
          <div className="border-b border-gray-200 overflow-x-auto">
            <nav className="flex">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setError("");
                    setSuccess("");
                  }}
                  className={`px-4 py-4 text-sm font-medium whitespace-nowrap transition-colors ${
                    activeTab === tab.id
                      ? "text-[#9d6a0d] border-b-2 border-[#e6b42b] bg-[#ffe55c]/5"
                      : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="p-8">
            {error && (
              <div className="mb-6 bg-red-50 border-l-4 border-red-500 p-4 rounded">
                <p className="text-red-700 text-sm font-medium">{error}</p>
              </div>
            )}

            {success && (
              <div className="mb-6 bg-green-50 border-l-4 border-green-500 p-4 rounded">
                <p className="text-green-700 text-sm font-medium">{success}</p>
              </div>
            )}

            {/* Profile Tab */}
            {activeTab === "profile" && (
              <form onSubmit={handleProfileSubmit(onProfileSubmit)} className="space-y-6">
                {/* Profile Image Section */}
                <div className="flex flex-col items-center mb-8 pb-8 border-b border-gray-200">
                  <div className="relative">
                    {previewImage ? (
                      <img
                        src={previewImage}
                        alt="Profile"
                        className="w-32 h-32 rounded-full object-cover shadow-lg border-4 border-[#e6b42b]"
                      />
                    ) : (
                      <div className="w-32 h-32 rounded-full bg-gradient-to-br from-[#e6b42b] via-[#9d6a0d] to-[#e6b42b] text-white flex items-center justify-center text-4xl font-bold shadow-lg border-4 border-[#e6b42b]">
                        {user?.name
                          ?.split(" ")
                          ?.map((n: string) => n[0])
                          ?.join("")
                          ?.slice(0, 2)
                          ?.toUpperCase() || "U"}
                      </div>
                    )}
                    <label className="absolute bottom-0 right-0 bg-[#e6b42b] hover:bg-[#9d6a0d] text-white rounded-full p-2 cursor-pointer shadow-lg transition-colors">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/gif,image/jpg"
                        onChange={handleImageChange}
                        className="hidden"
                        disabled={loading}
                      />
                    </label>
                  </div>
                  <p className="text-sm text-gray-600 mt-4 text-center">Click the camera icon to upload a profile photo</p>
                  {profileImage && <p className="text-sm text-blue-600 mt-2">New image selected: {profileImage.name}</p>}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Full Name *</label>
                  <input
                    type="text"
                    {...registerProfile("name", { required: "Name is required" })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                    placeholder="Enter your full name"
                  />
                  {profileErrors.name && <p className="mt-1 text-sm text-red-600">{profileErrors.name.message}</p>}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Email Address *</label>
                  <input
                    type="email"
                    {...registerProfile("email", {
                      required: "Email is required",
                      pattern: {
                        value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                        message: "Please enter a valid email address",
                      },
                    })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                    placeholder="your.email@example.com"
                  />
                  {profileErrors.email && <p className="mt-1 text-sm text-red-600">{profileErrors.email.message}</p>}
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-6 py-3 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </form>
            )}

            {/* Password Tab */}
            {activeTab === "password" && (
              <form onSubmit={handlePasswordSubmit(onPasswordSubmit)} className="space-y-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Current Password *</label>
                  <div className="relative">
                    <input
                      type={showCurrentPassword ? "text" : "password"}
                      {...registerPassword("currentPassword", { required: "Current password is required" })}
                      className="w-full px-4 py-3 pr-12 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                      placeholder="Enter your current password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 transition"
                      aria-label={showCurrentPassword ? "Hide password" : "Show password"}
                    >
                      {showCurrentPassword ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                  {passwordErrors.currentPassword && (
                    <p className="mt-1 text-sm text-red-600">{passwordErrors.currentPassword.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">New Password *</label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? "text" : "password"}
                      {...registerPassword("newPassword", {
                        required: "New password is required",
                        minLength: { value: 6, message: "Password must be at least 6 characters" },
                      })}
                      className="w-full px-4 py-3 pr-12 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                      placeholder="Enter new password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 transition"
                      aria-label={showNewPassword ? "Hide password" : "Show password"}
                    >
                      {showNewPassword ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                  {passwordErrors.newPassword && (
                    <p className="mt-1 text-sm text-red-600">{passwordErrors.newPassword.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Confirm New Password *</label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      {...registerPassword("confirmPassword", {
                        required: "Please confirm your new password",
                        validate: (value) => value === watch("newPassword") || "Passwords do not match",
                      })}
                      className="w-full px-4 py-3 pr-12 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                      placeholder="Confirm new password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 transition"
                      aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    >
                      {showConfirmPassword ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                  {passwordErrors.confirmPassword && (
                    <p className="mt-1 text-sm text-red-600">{passwordErrors.confirmPassword.message}</p>
                  )}
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-6 py-3 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? "Updating..." : "Update Password"}
                  </button>
                </div>
              </form>
            )}

            {/* Company Info Tab */}
            {activeTab === "company" && (
              <div className="space-y-6">
                {companyLoading ? (
                  <p className="text-gray-600">Loading company information...</p>
                ) : company ? (
                  <>
                    <div className="grid grid-cols-2 gap-6">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Company Name</label>
                        <input
                          type="text"
                          value={companyForm?.name || ""}
                          onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })}
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
                        <input
                          type="email"
                          value={companyForm?.email || ""}
                          onChange={(e) => setCompanyForm({ ...companyForm, email: e.target.value })}
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Phone</label>
                        <input
                          type="tel"
                          value={companyForm?.phone || ""}
                          onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })}
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Website</label>
                        <input
                          type="url"
                          value={companyForm?.website || ""}
                          onChange={(e) => setCompanyForm({ ...companyForm, website: e.target.value })}
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Address</label>
                        <input
                          type="text"
                          value={companyForm?.address || ""}
                          onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })}
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">City</label>
                        <input
                          type="text"
                          value={companyForm?.city || ""}
                          onChange={(e) => setCompanyForm({ ...companyForm, city: e.target.value })}
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Postal Code</label>
                        <input
                          type="text"
                          value={companyForm?.postalCode || ""}
                          onChange={(e) => setCompanyForm({ ...companyForm, postalCode: e.target.value })}
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Industry</label>
                        <input
                          type="text"
                          value={companyForm?.industry || ""}
                          onChange={(e) => setCompanyForm({ ...companyForm, industry: e.target.value })}
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        onClick={saveCompanyInfo}
                        disabled={companyLoading}
                        className="px-6 py-3 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {companyLoading ? "Saving..." : "Save Company Info"}
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="text-gray-600">No company information found</p>
                )}
              </div>
            )}

            {/* Working Hours Tab */}
            {activeTab === "working-hours" && (
              <div className="space-y-6">
                {whLoading && !whEditing ? (
                  <p className="text-gray-600">Loading working hours...</p>
                ) : (
                  <>
                    <div className="space-y-4">
                      {daysOfWeek.map((day) => (
                        <div key={day} className="flex items-center gap-4 p-4 border border-gray-200 rounded-lg">
                          <input
                            type="checkbox"
                            checked={workingHours[day]?.enabled || false}
                            onChange={(e) =>
                              setWorkingHours({
                                ...workingHours,
                                [day]: { ...workingHours[day], enabled: e.target.checked },
                              })
                            }
                            disabled={!whEditing}
                            className="w-5 h-5 text-[#e6b42b]"
                          />
                          <label className="w-24 font-medium capitalize text-gray-700">{day}</label>
                          {workingHours[day]?.enabled && (
                            <>
                              <input
                                type="time"
                                value={workingHours[day]?.start || "09:00"}
                                onChange={(e) =>
                                  setWorkingHours({
                                    ...workingHours,
                                    [day]: { ...workingHours[day], start: e.target.value },
                                  })
                                }
                                disabled={!whEditing}
                                className="px-3 py-2 border border-gray-300 rounded"
                              />
                              <span className="text-gray-400">to</span>
                              <input
                                type="time"
                                value={workingHours[day]?.end || "17:00"}
                                onChange={(e) =>
                                  setWorkingHours({
                                    ...workingHours,
                                    [day]: { ...workingHours[day], end: e.target.value },
                                  })
                                }
                                disabled={!whEditing}
                                className="px-3 py-2 border border-gray-300 rounded"
                              />
                            </>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-end gap-3">
                      {!whEditing ? (
                        <button
                          onClick={() => setWhEditing(true)}
                          className="px-6 py-3 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition"
                        >
                          Edit
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() => setWhEditing(false)}
                            className="px-6 py-3 bg-gray-300 text-gray-700 font-semibold rounded-lg"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={saveWorkingHours}
                            disabled={whLoading}
                            className="px-6 py-3 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md disabled:opacity-50"
                          >
                            {whLoading ? "Saving..." : "Save"}
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Clock-In Location Tab */}
            {activeTab === "clock-in-location" && (
              <div className="space-y-6">
                {cilLoading && !cilEditing ? (
                  <p className="text-gray-600">Loading clock-in location...</p>
                ) : (
                  <>
                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-3">
                          Select Clock-In Location
                        </label>
                        <p className="text-sm text-gray-600 mb-4">
                          Choose the location where employees must be present to clock in. You can also set an allowed radius.
                        </p>
                        {cilEditing ? (
                          <MapboxPicker
                            accessToken="pk.eyJ1IjoibW5ndWdpIiwiYSI6ImNtZDdidWowYTBmbHIya3IwNHY1a2swcTMifQ.R6sixuH45tr9wXQG-Rn3hw"
                            latitude={clockInLocation.latitude}
                            longitude={clockInLocation.longitude}
                            onLocationChange={(lat, lng) => {
                              setClockInLocation(prev => ({ ...prev, latitude: lat, longitude: lng }));
                            }}
                          />
                        ) : (
                          <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                            <p className="text-gray-900">
                              <strong>Latitude:</strong> {clockInLocation.latitude ?? "Not set"}
                            </p>
                            <p className="text-gray-900 mt-2">
                              <strong>Longitude:</strong> {clockInLocation.longitude ?? "Not set"}
                            </p>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Allowed Radius (meters)
                        </label>
                        <p className="text-sm text-gray-600 mb-3">
                          Employees must be within this distance from the clock-in location.
                        </p>
                        {cilEditing ? (
                          <input
                            type="number"
                            min="1"
                            value={clockInLocation.radiusMeters}
                            onChange={(e) => setClockInLocation(prev => ({ ...prev, radiusMeters: Number(e.target.value) }))}
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                          />
                        ) : (
                          <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                            <p className="text-gray-900">{clockInLocation.radiusMeters} meters</p>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex justify-end gap-3">
                      {!cilEditing ? (
                        <button
                          onClick={() => setCilEditing(true)}
                          className="px-6 py-3 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition"
                        >
                          Edit
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() => {
                              setCilEditing(false);
                              loadClockInLocation(); // Reload to reset changes
                            }}
                            className="px-6 py-3 bg-gray-300 text-gray-700 font-semibold rounded-lg"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={saveClockInLocation}
                            disabled={cilLoading}
                            className="px-6 py-3 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md disabled:opacity-50"
                          >
                            {cilLoading ? "Saving..." : "Save"}
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Holidays Tab */}
            {activeTab === "holidays" && (
              <div className="space-y-6">
                <button
                  onClick={() => setShowCreateHolidayModal(true)}
                  className="px-4 py-2 bg-[#e6b42b] text-white font-semibold rounded-lg hover:bg-[#d9a81f] transition"
                >
                  + Add Holiday
                </button>

                {showCreateHolidayModal && (
                  <div className="p-4 border border-gray-200 rounded-lg bg-gray-50">
                    <h3 className="font-semibold text-gray-900 mb-4">Add New Holiday</h3>
                    <div className="space-y-4">
                      <input
                        type="text"
                        placeholder="Holiday name"
                        value={newHoliday.name}
                        onChange={(e) => setNewHoliday({ ...newHoliday, name: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                      />
                      <input
                        type="date"
                        value={newHoliday.date}
                        onChange={(e) => setNewHoliday({ ...newHoliday, date: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setShowCreateHolidayModal(false)}
                          className="px-4 py-2 bg-gray-300 rounded-lg"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={createHoliday}
                          disabled={holidaysLoading}
                          className="px-4 py-2 bg-[#e6b42b] text-white rounded-lg disabled:opacity-50"
                        >
                          {holidaysLoading ? "Creating..." : "Add"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  {holidays.map((holiday) => (
                    <div key={holiday.id} className="flex justify-between items-center p-4 border border-gray-200 rounded-lg">
                      <div>
                        <h4 className="font-semibold text-gray-900">{holiday.name}</h4>
                        <p className="text-sm text-gray-600">{formatDate(holiday.date)}</p>
                      </div>
                      <button
                        onClick={() => deleteHoliday(holiday.id)}
                        className="px-3 py-1 bg-red-500 text-white rounded hover:bg-red-600 transition"
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Leave Policies Tab */}
            {activeTab === "leave-policies" && (
              <div className="space-y-6">
                <button
                  onClick={() => setShowCreatePolicyModal(true)}
                  className="px-4 py-2 bg-[#e6b42b] text-white font-semibold rounded-lg hover:bg-[#d9a81f] transition"
                >
                  + Create Leave Policy
                </button>

                {showCreatePolicyModal && (
                  <div className="p-4 border border-gray-200 rounded-lg bg-gray-50">
                    <h3 className="font-semibold text-gray-900 mb-4">Create Leave Policy</h3>
                    <div className="space-y-4">
                      <input
                        type="text"
                        placeholder="Leave type (e.g., Annual Leave)"
                        value={newPolicy.leaveType}
                        onChange={(e) => setNewPolicy({ ...newPolicy, leaveType: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                      />
                      <input
                        type="number"
                        placeholder="Days per year"
                        value={newPolicy.daysPerYear}
                        onChange={(e) => setNewPolicy({ ...newPolicy, daysPerYear: parseInt(e.target.value) })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                      />
                      <textarea
                        placeholder="Description"
                        value={newPolicy.description}
                        onChange={(e) => setNewPolicy({ ...newPolicy, description: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                        rows={3}
                      />
                      <div className="flex gap-4">
                        <label className="flex items-center">
                          <input
                            type="checkbox"
                            checked={newPolicy.isCarryoverAllowed}
                            onChange={(e) => setNewPolicy({ ...newPolicy, isCarryoverAllowed: e.target.checked })}
                            className="w-4 h-4 text-[#e6b42b]"
                          />
                          <span className="ml-2 text-sm text-gray-700">Allow carryover</span>
                        </label>
                        {newPolicy.isCarryoverAllowed && (
                          <input
                            type="number"
                            placeholder="Max carryover days"
                            value={newPolicy.maxCarryoverDays}
                            onChange={(e) => setNewPolicy({ ...newPolicy, maxCarryoverDays: parseInt(e.target.value) })}
                            className="px-3 py-1 border border-gray-300 rounded text-sm"
                          />
                        )}
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setShowCreatePolicyModal(false)}
                          className="px-4 py-2 bg-gray-300 rounded-lg"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={createLeavePolicy}
                          disabled={policiesLoading}
                          className="px-4 py-2 bg-[#e6b42b] text-white rounded-lg disabled:opacity-50"
                        >
                          {policiesLoading ? "Creating..." : "Create"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  {leavePolicies.map((policy) => (
                    <div key={policy.id} className="p-4 border border-gray-200 rounded-lg">
                      <h4 className="font-semibold text-gray-900">{policy.leaveType}</h4>
                      <p className="text-sm text-gray-600">{policy.daysPerYear} days per year</p>
                      {policy.description && <p className="text-sm text-gray-700 mt-2">{policy.description}</p>}
                      {policy.isCarryoverAllowed && (
                        <p className="text-xs text-gray-600 mt-1">Max carryover: {policy.maxCarryoverDays} days</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
