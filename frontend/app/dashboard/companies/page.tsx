"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/api";
import { User } from "@/lib/types";

interface Company {
  id: number;
  name: string;
  kraPin?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  postalCode?: string;
  createdAt: string;
  registrationNumber?: string;
  industry?: string;
  website?: string;
  businessType?: string;
  incorporationDate?: string;
  numberOfEmployees?: number;
  isActive?: boolean;
}

interface CompanyFormData {
  companyName: string;
  email: string;
  phone: string;
  hrName: string;
  hrEmail: string;
  hrPassword: string;
}

interface HRManagerFormData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}

export default function CompaniesPage() {
  const router = useRouter();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [createdCompany, setCreatedCompany] = useState<Company | null>(null);
  const [showHRModal, setShowHRModal] = useState(false);
  const [hrManagerData, setHRManagerData] = useState<{ name: string; email: string; temporaryPassword: string } | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [showUserMenu, setShowUserMenu] = useState(false);

  useEffect(() => {
    const userStr = typeof window !== "undefined" ? localStorage.getItem("user") : null;
    if (userStr) {
      setUser(JSON.parse(userStr));
    }
  }, []);

  useEffect(() => {
    loadCompanies();
  }, []);

  const loadCompanies = async () => {
    try {
      const data = await apiClient.getCompanies();
      setCompanies(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to load companies:", error);
      setCompanies([]);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCompany = async (data: CompanyFormData) => {
    try {
      const response = await apiClient.createCompany(data);
      await loadCompanies();
      setShowCreateModal(false);
      // Show success message
      alert(`Company "${response.company.name}" and HR Manager "${response.hrManager?.name || data.hrName}" created successfully!`);
    } catch (error: any) {
      throw error;
    }
  };

  const handleCreateHR = async (data: HRManagerFormData) => {
    try {
      const result = await apiClient.createHRManager(createdCompany!.id, data);
      setShowHRModal(false);
      setHRManagerData({
        name: `${result.firstName} ${result.lastName}`,
        email: result.email,
        temporaryPassword: result.temporaryPassword || ""
      });
      setCreatedCompany(null);
    } catch (error: any) {
      throw error;
    }
  };

  const handleLogout = () => {
    apiClient.clearToken();
    if (typeof window !== "undefined") {
      localStorage.removeItem("user");
    }
    router.push("/login");
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center space-y-4">
          <div className="w-12 h-12 border-4 border-[#e6b42b] border-t-transparent rounded-full animate-spin"></div>
          <div className="text-lg font-medium text-gray-600">Loading companies...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-screen bg-gradient-to-br from-gray-50 via-[#ffe55c]/5 to-gray-100 relative overflow-hidden">
      {/* Decorative Background Elements */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-br from-[#ffe55c]/10 to-[#e6b42b]/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2"></div>
      <div className="absolute bottom-0 left-0 w-80 h-80 bg-gradient-to-tr from-[#9d6a0d]/5 to-[#e6b42b]/5 rounded-full blur-3xl translate-y-1/2 -translate-x-1/2"></div>
      
      {/* Top Navigation Bar */}
      <div className="relative z-10 -mx-8 -mt-8 mb-6">
        {/* Nav Background with Gradient */}
        <div className="absolute inset-0 bg-gradient-to-r from-white via-[#ffe55c]/5 to-white"></div>
        <div className="absolute inset-0 backdrop-blur-md bg-white/70"></div>
        
        {/* Nav Content */}
        <div className="relative px-8 pt-6 pb-5 border-b border-gray-200/50 shadow-md">
          <div className="flex justify-between items-center max-w-7xl mx-auto">
            {/* Left Section - Action Button */}
            <div className="flex items-center gap-4">
              <button
                onClick={() => setShowCreateModal(true)}
                className="px-4 py-2 text-sm bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition-all duration-200 ease-in-out transform hover:scale-105 hover:shadow-lg flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Add Company
              </button>
            </div>

            {/* Right Section - User Menu */}
            <div className="relative">
              <button
                onClick={() => setShowUserMenu(!showUserMenu)}
                className="flex items-center gap-2.5 hover:bg-white/80 rounded-lg px-3 py-2 transition-all duration-200 border border-transparent hover:border-gray-200 hover:shadow-md"
              >
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#e6b42b] via-[#9d6a0d] to-[#e6b42b] text-white flex items-center justify-center font-bold shadow-md ring-2 ring-white text-sm">
                  {user?.firstName?.[0]}{user?.lastName?.[0]}
                </div>
                <div className="text-left">
                  <div className="text-sm font-semibold text-gray-900">
                    {user?.firstName} {user?.lastName}
                  </div>
                  <div className="text-xs text-gray-500 capitalize font-medium">{user?.role?.replace('_', ' ')}</div>
                </div>
                <svg
                  className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${showUserMenu ? 'rotate-180' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {/* Dropdown Menu */}
              {showUserMenu && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-2xl border border-gray-200 overflow-hidden z-20 animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="px-5 py-4 bg-gradient-to-r from-[#ffe55c]/10 to-[#e6b42b]/10 border-b border-gray-200">
                    <div className="text-sm font-semibold text-gray-900">
                      {user?.firstName} {user?.lastName}
                    </div>
                    <div className="text-xs text-gray-600 mt-1">{user?.email}</div>
                    <div className="mt-2 inline-block px-3 py-1 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white text-xs font-medium rounded-full">
                      {user?.role?.replace('_', ' ')}
                    </div>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="w-full text-left px-5 py-3 text-sm text-red-600 hover:bg-red-50 transition-colors flex items-center gap-3 font-medium"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                    </svg>
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Page Content */}
      <div className="px-8 relative z-10">
        <div className="mb-8 text-center">
          <h1 className="text-4xl font-extrabold bg-gradient-to-r from-gray-900 via-[#9d6a0d] to-gray-900 bg-clip-text text-transparent">
            Companies
          </h1>
          <p className="text-gray-600 mt-2">Manage and setup company accounts</p>
        </div>

      {companies.length === 0 ? (
        <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-xl p-12 text-center border border-white/50">
          <div className="w-24 h-24 bg-gradient-to-br from-[#ffe55c]/30 to-[#e6b42b]/30 rounded-full flex items-center justify-center mx-auto mb-6 shadow-lg">
            <span className="text-5xl">🏢</span>
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">No Companies Yet</h2>
          <p className="text-gray-600 mb-6">Get started by creating your first company account</p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-6 py-3 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition"
          >
            Create First Company
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {companies.map((company) => (
            <div
              key={company.id}
              className="bg-white/80 backdrop-blur-sm rounded-xl shadow-lg hover:shadow-2xl transition-all duration-300 p-6 border border-white/50 cursor-pointer hover:-translate-y-1 group"
              onClick={() => setSelectedCompany(company)}
            >
              <div className="flex items-center mb-4">
                <div className="w-12 h-12 bg-gradient-to-br from-[#e6b42b] to-[#9d6a0d] rounded-lg flex items-center justify-center text-white text-xl font-bold shadow-md group-hover:shadow-lg transition-shadow">
                  {company.name[0]}
                </div>
                <div className="ml-4 flex-1">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold text-gray-900 group-hover:text-[#9d6a0d] transition-colors">{company.name}</h3>
                    <span className={`px-2.5 py-1 text-xs font-semibold rounded-full ${
                      company.isActive !== false
                        ? 'bg-green-100 text-green-800'
                        : 'bg-red-100 text-red-800'
                    }`}>
                      {company.isActive !== false ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="text-sm text-gray-500">
                    Created {new Date(company.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
              
              <div className="space-y-2">
                {company.kraPin && (
                  <div className="flex items-center text-sm">
                    <span className="text-gray-500 w-24">KRA PIN:</span>
                    <span className="text-gray-900 font-medium">{company.kraPin}</span>
                  </div>
                )}
                {company.email && (
                  <div className="flex items-center text-sm">
                    <span className="text-gray-500 w-24">Email:</span>
                    <span className="text-gray-900 font-medium">{company.email}</span>
                  </div>
                )}
                {company.phone && (
                  <div className="flex items-center text-sm">
                    <span className="text-gray-500 w-24">Phone:</span>
                    <span className="text-gray-900 font-medium">{company.phone}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      </div>

      {showCreateModal && (
        <CreateCompanyModal
          onClose={() => setShowCreateModal(false)}
          onCreate={handleCreateCompany}
        />
      )}

      {createdCompany && !showHRModal && (
        <CompanyCreatedModal
          company={createdCompany}
          onCreateHR={() => setShowHRModal(true)}
          onClose={() => setCreatedCompany(null)}
        />
      )}

      {showHRModal && createdCompany && (
        <CreateHRModal
          company={createdCompany}
          onClose={() => {
            setShowHRModal(false);
            setCreatedCompany(null);
          }}
          onCreate={handleCreateHR}
        />
      )}

      {hrManagerData && (
        <HRCredentialsModal
          hrManager={hrManagerData}
          onClose={() => setHRManagerData(null)}
        />
      )}

      {selectedCompany && (
        <CompanyDetailModal
          company={selectedCompany}
          onClose={() => setSelectedCompany(null)}
          onUpdate={() => {
            setSelectedCompany(null);
            loadCompanies();
          }}
        />
      )}
    </div>
  );
}

function CreateCompanyModal({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (data: CompanyFormData) => Promise<void>;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CompanyFormData>();

  const onSubmit = async (data: CompanyFormData) => {
    setLoading(true);
    setError("");
    try {
      await onCreate(data);
    } catch (err: any) {
      // Extract the specific error message from the backend
      const errorMessage = err.message || "Failed to create company";
      
      // Display the exact error message from the backend
      // Backend returns specific messages like:
      // - "Company name already exists"
      // - "Company email already exists"
      // - "Company phone already exists"
      // - "Company KRA PIN already exists"
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-2xl p-8 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <h2 className="text-2xl font-bold text-gray-900 mb-6">Setup New Company</h2>
        
        {error && (
          <div className="mb-4 bg-red-50 border-l-4 border-red-500 p-4 rounded">
            <div className="flex items-start">
              <svg className="w-5 h-5 text-red-500 mt-0.5 mr-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
              <p className="text-red-700 text-sm font-medium">{error}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {/* Company Details Section */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b pb-2">Company Information</h3>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Company Name *
              </label>
              <input
                type="text"
                {...register("companyName", {
                  required: "Company name is required",
                  minLength: {
                    value: 2,
                    message: "Company name must be at least 2 characters",
                  },
                })}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                placeholder="Enter company name"
              />
              {errors.companyName && (
                <p className="mt-1 text-sm text-red-600">{errors.companyName.message}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Company Email *
              </label>
              <input
                type="email"
                {...register("email", {
                  required: "Email is required",
                  pattern: {
                    value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                    message: "Please enter a valid email address",
                  },
                })}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                placeholder="company@example.com"
              />
              {errors.email && (
                <p className="mt-1 text-sm text-red-600">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Primary Contact Phone *
              </label>
              <input
                type="tel"
                {...register("phone", {
                  required: "Phone number is required",
                  pattern: {
                    value: /^(\+254|0)[17]\d{8}$/,
                    message: "Please enter a valid Kenyan phone number",
                  },
                })}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                placeholder="+254712345678"
              />
              {errors.phone && (
                <p className="mt-1 text-sm text-red-600">{errors.phone.message}</p>
              )}
            </div>
          </div>

          {/* HR Manager Details Section */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b pb-2">HR Manager Account</h3>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                HR Manager Name *
              </label>
              <input
                type="text"
                {...register("hrName", {
                  required: "HR Manager name is required",
                  minLength: {
                    value: 2,
                    message: "Name must be at least 2 characters",
                  },
                })}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                placeholder="John Doe"
              />
              {errors.hrName && (
                <p className="mt-1 text-sm text-red-600">{errors.hrName.message}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                HR Manager Email *
              </label>
              <input
                type="email"
                {...register("hrEmail", {
                  required: "HR email is required",
                  pattern: {
                    value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                    message: "Please enter a valid email address",
                  },
                })}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                placeholder="hr@company.com"
              />
              {errors.hrEmail && (
                <p className="mt-1 text-sm text-red-600">{errors.hrEmail.message}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                HR Manager Password *
              </label>
              <input
                type="password"
                {...register("hrPassword", {
                  required: "Password is required",
                  minLength: {
                    value: 6,
                    message: "Password must be at least 6 characters",
                  },
                })}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                placeholder="Minimum 6 characters"
              />
              {errors.hrPassword && (
                <p className="mt-1 text-sm text-red-600">{errors.hrPassword.message}</p>
              )}
            </div>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-800">
            <p className="font-medium mb-1">📝 Note</p>
            <p className="text-xs">Additional company details (KRA PIN, address, registration number, etc.) can be updated later by the HR Manager from the company settings page.</p>
          </div>

          <div className="flex justify-center space-x-3 pt-6">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-6 py-2.5 text-yellow-700 bg-yellow-100 border border-yellow-300 rounded-lg hover:bg-yellow-200 transition font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 bg-green-600 text-white font-semibold rounded-lg shadow-md hover:bg-green-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <span className="flex items-center">
                  <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Creating...
                </span>
              ) : (
                "Create Company & HR Account"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CompanyDetailModal({
  company,
  onClose,
  onUpdate,
}: {
  company: Company;
  onClose: () => void;
  onUpdate: () => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [formData, setFormData] = useState({
    name: company.name || "",
    email: company.email || "",
    phone: company.phone || "",
    kraPin: company.kraPin || "",
    address: company.address || "",
    city: company.city || "",
    postalCode: company.postalCode || "",
    registrationNumber: company.registrationNumber || "",
    industry: company.industry || "",
    website: company.website || "",
    businessType: company.businessType || "",
    incorporationDate: company.incorporationDate ? new Date(company.incorporationDate).toISOString().split('T')[0] : "",
    numberOfEmployees: company.numberOfEmployees?.toString() || "",
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const updateData: any = {
        name: formData.name,
        email: formData.email || undefined,
        phone: formData.phone || undefined,
        kraPin: formData.kraPin || undefined,
        address: formData.address || undefined,
        city: formData.city || undefined,
        postalCode: formData.postalCode || undefined,
        registrationNumber: formData.registrationNumber || undefined,
        industry: formData.industry || undefined,
        website: formData.website || undefined,
        businessType: formData.businessType || undefined,
        incorporationDate: formData.incorporationDate || undefined,
        numberOfEmployees: formData.numberOfEmployees ? parseInt(formData.numberOfEmployees) : undefined,
      };

      await apiClient.updateCompanyAsAdmin(company.id, updateData);
      window.location.reload(); // Reload to show updated data
    } catch (err: any) {
      setError(err.message || "Failed to update company");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-2xl p-8 max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold text-gray-900">
            {isEditing ? "Edit Company" : "Company Details"}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition text-3xl leading-none"
          >
            ×
          </button>
        </div>

        {error && (
          <div className="mb-4 bg-red-50 border-l-4 border-red-500 p-4 rounded">
            <p className="text-red-700 text-sm">{error}</p>
          </div>
        )}

        {!isEditing ? (
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center">
                <span className="mr-2">🏢</span> Company Information
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <InfoItem label="Company Name" value={company.name} />
                <InfoItem label="Email" value={company.email} />
                <InfoItem label="Phone" value={company.phone} />
                <InfoItem label="Registration Number" value={company.registrationNumber} />
                <InfoItem label="Industry" value={company.industry} />
                <InfoItem label="Business Type" value={company.businessType} />
                <InfoItem label="Website" value={company.website} />
                <InfoItem label="Number of Employees" value={company.numberOfEmployees?.toString()} />
                <InfoItem 
                  label="Incorporation Date" 
                  value={company.incorporationDate ? new Date(company.incorporationDate).toLocaleDateString() : undefined} 
                />
                <InfoItem 
                  label="Created Date" 
                  value={new Date(company.createdAt).toLocaleDateString()} 
                />
              </div>
            </div>

            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center">
                <span className="mr-2">📋</span> Statutory Information
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <InfoItem label="KRA PIN" value={company.kraPin} />
              </div>
            </div>

            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center">
                <span className="mr-2">📍</span> Address
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <InfoItem label="Address" value={company.address} />
                <InfoItem label="City" value={company.city} />
                <InfoItem label="Postal Code" value={company.postalCode} />
              </div>
            </div>

            <div className="flex justify-between items-center mt-6 pt-4 border-t">
              <div className="flex gap-3">
                <button
                  onClick={() => setIsEditing(true)}
                  className="px-6 py-2.5 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition"
                >
                  Edit Company
                </button>
                <button
                  onClick={async () => {
                    if (confirm(`Are you sure you want to ${company.isActive ? 'deactivate' : 'activate'} this company?`)) {
                      try {
                        await apiClient.updateCompanyStatus(company.id, !company.isActive);
                        onUpdate();
                      } catch (err: any) {
                        alert(err.message || 'Failed to update company status');
                      }
                    }
                  }}
                  className={`px-6 py-2.5 ${
                    company.isActive 
                      ? 'bg-yellow-600 hover:bg-yellow-700' 
                      : 'bg-green-600 hover:bg-green-700'
                  } text-white font-semibold rounded-lg shadow-md transition`}
                >
                  {company.isActive ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  onClick={() => setShowDeleteConfirm(true)}
                  className="px-6 py-2.5 bg-red-600 text-white font-semibold rounded-lg shadow-md hover:bg-red-700 transition"
                >
                  Delete Company
                </button>
              </div>
              <button
                onClick={onClose}
                className="px-5 py-2.5 bg-gray-100 text-gray-700 font-medium rounded-lg hover:bg-gray-200 transition"
              >
                Close
              </button>
            </div>

            {/* Delete Confirmation Modal */}
            {showDeleteConfirm && (
              <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
                <div className="bg-white rounded-xl shadow-2xl p-8 max-w-md w-full">
                  <h3 className="text-xl font-bold text-red-600 mb-4">⚠️ Delete Company</h3>
                  <p className="text-gray-700 mb-6">
                    Are you sure you want to permanently delete <strong>{company.name}</strong>? 
                    This will also delete all associated users and data. This action cannot be undone.
                  </p>
                  <div className="flex gap-3 justify-end">
                    <button
                      onClick={() => setShowDeleteConfirm(false)}
                      className="px-5 py-2.5 bg-gray-100 text-gray-700 font-medium rounded-lg hover:bg-gray-200 transition"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={async () => {
                        try {
                          await apiClient.deleteCompany(company.id);
                          onClose();
                          onUpdate();
                        } catch (err: any) {
                          alert(err.message || 'Failed to delete company');
                        }
                      }}
                      className="px-5 py-2.5 bg-red-600 text-white font-semibold rounded-lg hover:bg-red-700 transition"
                    >
                      Yes, Delete Company
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center">
                <span className="mr-2">🏢</span> Company Information
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <FormField label="Company Name *" name="name" value={formData.name} onChange={handleChange} required />
                <FormField label="Email" name="email" type="email" value={formData.email} onChange={handleChange} />
                <FormField label="Phone" name="phone" type="tel" value={formData.phone} onChange={handleChange} />
                <FormField label="Registration Number" name="registrationNumber" value={formData.registrationNumber} onChange={handleChange} />
                <FormField label="Industry" name="industry" value={formData.industry} onChange={handleChange} placeholder="e.g., Technology, Finance" />
                <FormField 
                  label="Business Type" 
                  name="businessType" 
                  value={formData.businessType} 
                  onChange={handleChange}
                  type="select"
                  options={["Limited Company", "Partnership", "Sole Proprietor", "NGO", "Other"]}
                />
                <FormField label="Website" name="website" type="url" value={formData.website} onChange={handleChange} placeholder="https://example.com" />
                <FormField label="Number of Employees" name="numberOfEmployees" type="number" value={formData.numberOfEmployees} onChange={handleChange} />
                <FormField label="Incorporation Date" name="incorporationDate" type="date" value={formData.incorporationDate} onChange={handleChange} />
              </div>
            </div>

            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center">
                <span className="mr-2">📋</span> Statutory Information
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <FormField label="KRA PIN" name="kraPin" value={formData.kraPin} onChange={handleChange} placeholder="A000000000A" />
              </div>
            </div>

            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center">
                <span className="mr-2">📍</span> Address
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <FormField label="Address" name="address" value={formData.address} onChange={handleChange} placeholder="Street address" />
                <FormField label="City" name="city" value={formData.city} onChange={handleChange} placeholder="e.g., Nairobi" />
                <FormField label="Postal Code" name="postalCode" value={formData.postalCode} onChange={handleChange} placeholder="00100" />
              </div>
            </div>

            <div className="flex justify-center space-x-3 pt-4 border-t">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                disabled={loading}
                className="px-6 py-2.5 text-yellow-700 bg-yellow-100 border border-yellow-300 rounded-lg hover:bg-yellow-200 transition font-medium disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-6 py-2.5 bg-green-600 text-white font-semibold rounded-lg shadow-md hover:bg-green-700 transition disabled:opacity-50"
              >
                {loading ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function FormField({ 
  label, 
  name, 
  value, 
  onChange, 
  type = "text", 
  required = false,
  placeholder = "",
  options = []
}: { 
  label: string; 
  name: string; 
  value: string; 
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
  options?: string[];
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">
        {label}
      </label>
      {type === "select" ? (
        <select
          name={name}
          value={value}
          onChange={onChange}
          required={required}
          className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
        >
          <option value="">Select...</option>
          {options.map(opt => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      ) : (
        <input
          type={type}
          name={name}
          value={value}
          onChange={onChange}
          required={required}
          placeholder={placeholder}
          className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
        />
      )}
    </div>
  );
}

function InfoItem({
  label,
  value,
}: {
  label: string;
  value?: string;
}) {
  return (
    <div className="bg-gray-50 p-3 rounded-lg">
      <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-1">{label}</p>
      <p className="text-sm font-semibold text-gray-900">{value || <span className="text-gray-400">Not provided</span>}</p>
    </div>
  );
}

function CompanyCreatedModal({
  company,
  onCreateHR,
  onClose,
}: {
  company: Company;
  onCreateHR: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-2xl p-8 max-w-md w-full">
        <div className="text-center">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Company Created!</h2>
          <p className="text-gray-600 mb-6">
            <span className="font-semibold">{company.name}</span> has been successfully created.
          </p>
          
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6 text-left">
            <p className="text-sm font-medium text-blue-900 mb-2">Next Step: Create HR Manager</p>
            <p className="text-xs text-blue-700">
              Create an HR Manager account to manage employees and update company details.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <button
              onClick={onCreateHR}
              className="w-full px-6 py-3 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition"
            >
              Create HR Manager
            </button>
            <button
              onClick={onClose}
              className="w-full px-6 py-3 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition font-medium"
            >
              Skip for Now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CreateHRModal({
  company,
  onClose,
  onCreate,
}: {
  company: Company;
  onClose: () => void;
  onCreate: (data: HRManagerFormData) => Promise<void>;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<HRManagerFormData>();

  const onSubmit = async (data: HRManagerFormData) => {
    setLoading(true);
    setError("");
    try {
      await onCreate(data);
    } catch (err: any) {
      setError(err.message || "Failed to create HR Manager");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-2xl p-8 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <h2 className="text-2xl font-bold text-gray-900 mb-2">Create HR Manager</h2>
        <p className="text-gray-600 mb-6">for <span className="font-semibold">{company.name}</span></p>
        
        {error && (
          <div className="mb-4 bg-red-50 border-l-4 border-red-500 p-4 rounded">
            <div className="flex items-start">
              <svg className="w-5 h-5 text-red-500 mt-0.5 mr-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
              <p className="text-red-700 text-sm font-medium">{error}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                First Name *
              </label>
              <input
                type="text"
                {...register("firstName", {
                  required: "First name is required",
                  minLength: {
                    value: 2,
                    message: "First name must be at least 2 characters",
                  },
                })}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                placeholder="John"
              />
              {errors.firstName && (
                <p className="mt-1 text-sm text-red-600">{errors.firstName.message}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Last Name *
              </label>
              <input
                type="text"
                {...register("lastName", {
                  required: "Last name is required",
                  minLength: {
                    value: 2,
                    message: "Last name must be at least 2 characters",
                  },
                })}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
                placeholder="Doe"
              />
              {errors.lastName && (
                <p className="mt-1 text-sm text-red-600">{errors.lastName.message}</p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Email *
            </label>
            <input
              type="email"
              {...register("email", {
                required: "Email is required",
                pattern: {
                  value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                  message: "Please enter a valid email address",
                },
              })}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
              placeholder="hr@company.com"
            />
            {errors.email && (
              <p className="mt-1 text-sm text-red-600">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Phone *
            </label>
            <input
              type="tel"
              {...register("phone", {
                required: "Phone number is required",
                pattern: {
                  value: /^(\+254|0)[17]\d{8}$/,
                  message: "Please enter a valid Kenyan phone number",
                },
              })}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900"
              placeholder="+254712345678"
            />
            {errors.phone && (
              <p className="mt-1 text-sm text-red-600">{errors.phone.message}</p>
            )}
          </div>

          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-sm text-yellow-800">
            <p className="font-medium mb-1">🔐 Temporary Password</p>
            <p className="text-xs">A temporary password will be generated and sent to the HR Manager's email. They will be required to change it on first login.</p>
          </div>

          <div className="flex justify-center space-x-3 pt-6">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-6 py-2.5 text-yellow-700 bg-yellow-100 border border-yellow-300 rounded-lg hover:bg-yellow-200 transition font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 bg-green-600 text-white font-semibold rounded-lg shadow-md hover:bg-green-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <span className="flex items-center">
                  <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Creating...
                </span>
              ) : (
                "Create HR Manager"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function HRCredentialsModal({
  hrManager,
  onClose,
}: {
  hrManager: { name: string; email: string; temporaryPassword: string };
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const copyToClipboard = () => {
    navigator.clipboard.writeText(hrManager.temporaryPassword);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-2xl p-8 max-w-2xl w-full">
        <div className="text-center mb-6">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">HR Manager Created Successfully!</h2>
          <p className="text-gray-600">Account details for <span className="font-semibold">{hrManager.name}</span></p>
        </div>

        <div className="space-y-4 bg-gray-50 rounded-lg p-6 border border-gray-200">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <div className="text-gray-900 font-mono text-sm bg-white px-3 py-2 rounded border border-gray-300">
              {hrManager.email}
            </div>
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Temporary Password</label>
            <div className="flex items-center space-x-2">
              <div className="flex-1 text-gray-900 font-mono text-sm bg-white px-3 py-2 rounded border border-gray-300">
                {hrManager.temporaryPassword}
              </div>
              <button
                onClick={copyToClipboard}
                className="px-4 py-2 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white rounded-lg hover:from-[#e6b42b] hover:to-[#ffe55c] transition flex items-center space-x-2"
              >
                {copied ? (
                  <>
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                    </svg>
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M8 3a1 1 0 011-1h2a1 1 0 110 2H9a1 1 0 01-1-1z" />
                      <path d="M6 3a2 2 0 00-2 2v11a2 2 0 002 2h8a2 2 0 002-2V5a2 2 0 00-2-2 3 3 0 01-3 3H9a3 3 0 01-3-3z" />
                    </svg>
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm text-amber-800 mt-6">
          <div className="flex items-start">
            <svg className="w-5 h-5 text-amber-500 mt-0.5 mr-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
            </svg>
            <div>
              <p className="font-medium mb-1">Important</p>
              <ul className="text-xs space-y-1 list-disc list-inside">
                <li>Share these credentials securely with the HR Manager</li>
                <li>They will be required to change the password on first login</li>
                <li>This password will not be shown again</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="flex justify-center mt-6">
          <button
            onClick={onClose}
            className="px-8 py-3 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-semibold rounded-lg shadow-md hover:from-[#e6b42b] hover:to-[#ffe55c] transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

