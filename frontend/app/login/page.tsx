"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { apiClient } from "@/lib/api";

interface LoginFormData {
  email: string;
  password: string;
  rememberMe: boolean;
}

interface Company {
  id: number;
  name: string;
  email: string;
  role: string;
}

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [showForgotPasswordMessage, setShowForgotPasswordMessage] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState("");
  const [forgotMessage, setForgotMessage] = useState("");
  
  // Company selection states
  const [showCompanySelector, setShowCompanySelector] = useState(false);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedEmail, setSelectedEmail] = useState("");
  const [selectedPassword, setSelectedPassword] = useState("");

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<LoginFormData>({
    defaultValues: {
      email: "",
      password: "",
      rememberMe: false,
    },
  });

  const rememberMe = watch("rememberMe");

  useEffect(() => {
    // SECURITY: Clear any credentials from URL (they should NEVER be in the URL)
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("email") || url.searchParams.has("password")) {
        // Remove credentials from URL immediately
        url.searchParams.delete("email");
        url.searchParams.delete("password");
        window.history.replaceState({}, "", url.pathname);
      }
    }

    // Check for remembered email
    const savedEmail = localStorage.getItem("rememberedEmail");
    if (savedEmail) {
      setValue("email", savedEmail);
      setValue("rememberMe", true);
    }
  }, [setValue]);

  const handleKeyPress = (e: React.KeyboardEvent) => {
    setCapsLockOn(e.getModifierState("CapsLock"));
  };

  const onSubmit = async (data: LoginFormData) => {
    setError("");
    setLoading(true);

    // Check for account lockout
    if (failedAttempts >= 5) {
      setError("Too many failed attempts. Please wait 5 minutes before trying again.");
      setLoading(false);
      return;
    }

    try {
      const response = await apiClient.login({ 
        email: data.email, 
        password: data.password 
      });
      
      // Check if we got multiple companies response (statusCode 200 with companies array)
      if (response.statusCode === 200 && response.companies) {
        // Show company selector
        setCompanies(response.companies);
        setSelectedEmail(data.email);
        setSelectedPassword(data.password);
        setShowCompanySelector(true);
        setLoading(false);
        return;
      }
      
      apiClient.setToken(response.token);
      
      // Store user info
      if (typeof window !== "undefined") {
        localStorage.setItem("user", JSON.stringify(response.user));
        
        // Handle remember me
        if (data.rememberMe) {
          localStorage.setItem("rememberedEmail", data.email);
        } else {
          localStorage.removeItem("rememberedEmail");
        }
      }

      // Redirect based on role and password change requirement
      // Check if forcePasswordChange flag is set
      if (response.forcePasswordChange || response.user.forcePasswordChange) {
        // Redirect to change password page
        router.push("/change-password");
      } else if (response.user.role === "system_admin") {
        router.push("/dashboard/companies");
      } else if (response.user.role === "employee") {
        router.push("/employee");
      } else {
        // All other roles (hr_manager, ceo, cfo, managing_director, finance_manager, payroll_officer, hr_officer, department_manager, team_lead, project_manager)
        // go to the main dashboard
        router.push("/dashboard");
      }
    } catch (err: any) {
      const errorMessage = err.message || "Login failed. Please check your credentials.";
      setError(errorMessage);
      // Don't increment failed attempts for company inactive errors
      if (!errorMessage.includes('company account is currently inactive')) {
        setFailedAttempts(prev => prev + 1);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCompanySelect = async (companyId: number) => {
    setError("");
    setLoading(true);

    try {
      const response = await apiClient.login({ 
        email: selectedEmail, 
        password: selectedPassword,
        companyId
      });
      
      // Make sure we got a valid token response, not another company selector response
      if (response.statusCode === 200 && response.companies) {
        setError("Unexpected error: Please select a company from the list");
        setLoading(false);
        return;
      }
      
      if (!response.token) {
        setError("Login failed: No authentication token received. Please try again.");
        setLoading(false);
        return;
      }
      
      apiClient.setToken(response.token);
      
      // Store user info
      if (typeof window !== "undefined") {
        localStorage.setItem("user", JSON.stringify(response.user));
      }

      // Reset company selector
      setShowCompanySelector(false);
      setCompanies([]);

      // Redirect based on role
      if (response.forcePasswordChange || response.user.forcePasswordChange) {
        router.push("/change-password");
      } else if (response.user.role === "system_admin") {
        router.push("/dashboard/companies");
      } else if (response.user.role === "employee") {
        router.push("/employee");
      } else {
        router.push("/dashboard");
      }
    } catch (err: any) {
      const errorMessage = err.message || "Login failed. Please try again.";
      setError(errorMessage);
      setFailedAttempts(prev => prev + 1);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#0a0a0a] via-[#211800] to-[#333333] p-3 sm:p-4 md:p-6">
      {/* Login Card */}
      <div className="w-full max-w-md mx-auto">
        <div className="bg-white rounded-2xl shadow-2xl p-5 sm:p-6 md:p-8 overflow-hidden">
          {/* Logo */}
          <div className="flex justify-center mb-8">
            <div className="w-24 h-24 flex items-center justify-center">
              <img 
                src="/logo.png" 
                alt="WorkFlex Logo" 
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
          </div>

          <div className="text-center mb-8">
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-2">WorkFlex</h1>
            <p className="text-sm sm:text-base text-gray-600">Sign in to your account</p>
          </div>

          <form 
            onSubmit={handleSubmit(onSubmit)} 
            method="POST"
            className="space-y-5"
          >
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1.5">
                Email Address
              </label>
              <input
                id="email"
                type="email"
                {...register("email", {
                  required: "Email is required",
                  pattern: {
                    value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                    message: "Please enter a valid email address",
                  },
                })}
                autoComplete="email"
                className="w-full px-4 py-3 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900 placeholder:text-gray-400"
                placeholder="Enter your email"
              />
              {errors.email && (
                <p className="mt-1.5 text-sm text-red-600 flex items-center">
                  <svg className="w-4 h-4 mr-1 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                  {errors.email.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  {...register("password", {
                    required: "Password is required",
                    minLength: {
                      value: 6,
                      message: "Password must be at least 6 characters",
                    },
                  })}
                  onKeyDown={handleKeyPress}
                  onKeyUp={handleKeyPress}
                  autoComplete="current-password"
                  className="w-full px-4 py-3 pr-12 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900 placeholder:text-gray-400"
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 transition"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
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
              {errors.password && (
                <p className="mt-1.5 text-sm text-red-600 flex items-center">
                  <svg className="w-4 h-4 mr-1 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                  {errors.password.message}
                </p>
              )}
              {capsLockOn && (
                <p className="mt-1.5 text-xs text-amber-600 flex items-center">
                  <svg className="w-4 h-4 mr-1" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                  Caps Lock is on
                </p>
              )}
            </div>

            {/* Forgot Password & Remember Me */}
            <div className="flex items-center justify-between">
              <label className="flex items-center cursor-pointer group">
                <input
                  type="checkbox"
                  {...register("rememberMe")}
                  className="w-4 h-4 text-[#e6b42b] bg-white border-gray-300 rounded focus:ring-2 focus:ring-[#e6b42b] transition cursor-pointer"
                />
                <span className="ml-2 text-sm text-gray-700 group-hover:text-gray-900 transition">
                  Remember me
                </span>
              </label>
              <button
                type="button"
                onClick={() => setShowForgotPasswordMessage(!showForgotPasswordMessage)}
                className="text-sm font-medium text-[#9d6a0d] hover:text-[#e6b42b] transition"
              >
                Forgot Password?
              </button>
            </div>

            {/* Forgot Password Form - shows when user clicks the button */}
            {showForgotPasswordMessage && (
              <div className="space-y-3">
                <p className="text-sm text-gray-700">Enter your account email to receive a password reset link.</p>
                <input
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="Enter your email"
                  className="w-full px-4 py-3 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-[#e6b42b] outline-none transition text-gray-900 placeholder:text-gray-400"
                />
                {forgotError && <p className="text-sm text-red-600">{forgotError}</p>}
                {forgotMessage && <p className="text-sm text-green-700">{forgotMessage}</p>}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setForgotError("");
                      setForgotMessage("");
                      const emailToUse = forgotEmail || (watch("email") as string) || "";
                      if (!emailToUse) {
                        setForgotError("Please enter your email address");
                        return;
                      }
                      setForgotLoading(true);
                      try {
                        await apiClient.forgotPassword(emailToUse);
                        setForgotMessage("If an eligible account matches that email, reset instructions will be sent.");
                      } catch (err: any) {
                        setForgotError(err.message || "Failed to send reset email. Please try again later.");
                      } finally {
                        setForgotLoading(false);
                      }
                    }}
                    disabled={forgotLoading}
                    className="flex-1 py-2 px-4 bg-[#e6b42b] text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {forgotLoading ? 'Sending...' : 'Reset Password'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowForgotPasswordMessage(false);
                      setForgotEmail("");
                      setForgotError("");
                      setForgotMessage("");
                    }}
                    className="py-2 px-4 border rounded-lg"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded">
                <div className="flex items-start">
                  <svg className="w-5 h-5 text-red-500 mt-0.5 mr-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                  </svg>
                  <div>
                    <p className="font-medium text-red-800 text-sm">Login Failed</p>
                    <p className="text-red-700 text-sm mt-1">{error}</p>
                    {failedAttempts >= 3 && failedAttempts < 5 && (
                      <p className="text-red-600 text-xs mt-2">
                        Warning: {5 - failedAttempts} attempt(s) remaining before temporary lockout
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-[#9d6a0d] via-[#e6b42b] to-[#9d6a0d] text-white py-3 px-4 rounded-lg hover:from-[#e6b42b] hover:via-[#ffe55c] hover:to-[#e6b42b] focus:ring-4 focus:ring-[#e6b42b]/30 disabled:opacity-50 disabled:cursor-not-allowed transition font-semibold shadow-lg shadow-[#e6b42b]/30"
            >
              {loading ? (
                <span className="flex items-center justify-center">
                  <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Signing in...
                </span>
              ) : (
                "Sign In"
              )}
            </button>
          </form>

          {/* Company Selector - Shows when user has email in multiple companies */}
          {showCompanySelector && companies.length > 0 && (
            <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <h3 className="text-sm font-semibold text-blue-900 mb-4">Select Your Company</h3>
              <p className="text-xs text-blue-700 mb-4">Your email is registered in multiple companies. Please select which company you want to log into:</p>
              <div className="space-y-2">
                {companies.map((company) => (
                  <button
                    key={company.id}
                    onClick={() => handleCompanySelect(company.id)}
                    disabled={loading}
                    className="w-full p-3 text-left border border-blue-300 rounded-lg hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed transition"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-gray-900">{company.name}</p>
                        <p className="text-xs text-gray-600">{company.role}</p>
                      </div>
                      <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowCompanySelector(false);
                  setCompanies([]);
                  setSelectedEmail("");
                  setSelectedPassword("");
                }}
                className="w-full mt-3 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50 transition"
              >
                Back to Login
              </button>
            </div>
          )}

          {/* Demo Credentials
          <div className="mt-6 p-4 bg-[#ffe55c]/10 border border-[#e6b42b]/30 rounded-lg">
            <p className="text-xs text-gray-600 font-medium mb-2 text-center">Demo Credentials</p>
            <div className="space-y-1 text-center">
              <p className="text-xs text-gray-600">Email: <span className="font-mono text-[#9d6a0d]">admin@workflex.com</span></p>
              <p className="text-xs text-gray-600">Password: <span className="font-mono text-[#9d6a0d]">Admin@123</span></p>
            </div>
          </div> */}

          {/* Footer */}
          <div className="mt-6 text-center">
            <p className="text-xs text-gray-500">
              © 2026 WorkFlex. All rights reserved.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
