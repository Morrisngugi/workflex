"use client";

import { useEffect, useState } from "react";
import { apiClient, getImageBaseUrl } from "@/lib/api";

export default function EmployeeProfilePage() {
  const [profile, setProfile] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [profileImage, setProfileImage] = useState<File | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const p = await apiClient.getProfile();
        setProfile(p);
        setName(p.name || "");
        setEmail(p.email || "");
        setPhone(p.phone || "");
        if (p.profileImageUrl) {
          setPreviewImage(`${getImageBaseUrl()}${p.profileImageUrl}`);
        }
      } catch (e: any) {
        console.error(e);
      }
    })();
  }, []);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Validate file size (5MB)
      if (file.size > 5 * 1024 * 1024) {
        alert("Image size must be less than 5MB");
        return;
      }
      
      // Validate file type
      if (!file.type.match(/image\/(jpeg|jpg|png|gif)/)) {
        alert("Only image files are allowed (JPEG, PNG, GIF)");
        return;
      }

      setProfileImage(file);
      // Create preview
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreviewImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      const res = await apiClient.updateEmployeeProfileWithImage({ 
        name, 
        email, 
        phone,
        profileImage 
      });
      setProfile(res.user);
      setProfileImage(null);
      if (res.user.profileImageUrl) {
        setPreviewImage(`${getImageBaseUrl()}${res.user.profileImageUrl}`);
      }
      alert("Profile updated successfully");
    } catch (e: any) {
      alert(e?.message || "Failed to update profile");
    } finally {
      setSaving(false);
    }
  };

  if (!profile) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#e6b42b]"></div>
      </div>
    );
  }

  const initials = profile.name
    ?.split(" ")
    ?.map((n: string) => n[0])
    ?.join("")
    ?.slice(0, 2)
    ?.toUpperCase() || "U";

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
      <h2 className="text-2xl font-bold text-gray-900 mb-8">My Profile</h2>
      
      {/* Profile Image Section */}
      <div className="flex flex-col items-center mb-10 pb-8 border-b border-gray-200">
        <div className="relative">
          {previewImage ? (
            <img
              src={previewImage}
              alt="Profile"
              className="w-32 h-32 rounded-full object-cover shadow-lg border-4 border-[#e6b42b]"
            />
          ) : (
            <div className="w-32 h-32 rounded-full bg-gradient-to-br from-[#e6b42b] via-[#9d6a0d] to-[#e6b42b] text-white flex items-center justify-center text-4xl font-bold shadow-lg border-4 border-[#e6b42b]">
              {initials}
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
              disabled={saving}
            />
          </label>
        </div>
        <p className="text-sm text-gray-600 mt-4 text-center">Click the camera icon to upload a profile photo</p>
        {profileImage && <p className="text-sm text-blue-600 mt-2">New image selected: {profileImage.name}</p>}
      </div>

      {/* Profile Form Section */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div>
          <label className="block text-sm text-gray-600 mb-1">Name</label>
          <input 
            value={name} 
            onChange={(e) => setName(e.target.value)} 
            className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#e6b42b] focus:ring-1 focus:ring-[#e6b42b]" 
          />
        </div>
        <div>
          <label className="block text-sm text-gray-600 mb-1">Email</label>
          <input 
            value={email} 
            onChange={(e) => setEmail(e.target.value)} 
            className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#e6b42b] focus:ring-1 focus:ring-[#e6b42b]" 
          />
        </div>
        <div>
          <label className="block text-sm text-gray-600 mb-1">Phone</label>
          <input 
            value={phone} 
            onChange={(e) => setPhone(e.target.value)} 
            className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:border-[#e6b42b] focus:ring-1 focus:ring-[#e6b42b]" 
          />
        </div>
      </div>

      {/* Action Buttons */}
      <div className="mb-8 pb-8 border-b border-gray-200">
        <button 
          onClick={handleSave} 
          disabled={saving} 
          className="px-6 py-2 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white rounded-lg hover:shadow-lg transition-shadow disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save Changes"}
        </button>
      </div>

      {/* Leave Balance Section */}
      <div>
        <h3 className="text-xl font-bold text-gray-900 mb-6">Leave Balance</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Annual Leave Card */}
          <div className="bg-blue-50 rounded-lg border border-blue-200 p-6">
            <h4 className="text-sm font-semibold text-gray-700 mb-4">Annual Leave</h4>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-gray-600 mb-1">Used</p>
                <p className="text-2xl font-bold text-red-600">{profile?.annualLeaveTaken || 0}</p>
                <p className="text-xs text-gray-500">days</p>
              </div>
              <div>
                <p className="text-xs text-gray-600 mb-1">Remaining</p>
                <p className="text-2xl font-bold text-blue-600">{(profile?.annualLeaveBalance || 0) - (profile?.annualLeaveTaken || 0)}</p>
                <p className="text-xs text-gray-500">days</p>
              </div>
              <div>
                <p className="text-xs text-gray-600 mb-1">Total</p>
                <p className="text-2xl font-bold text-gray-900">{profile?.annualLeaveBalance || 0}</p>
                <p className="text-xs text-gray-500">days</p>
              </div>
            </div>
          </div>

          {/* Sick Leave Card */}
          <div className="bg-orange-50 rounded-lg border border-orange-200 p-6">
            <h4 className="text-sm font-semibold text-gray-700 mb-4">Sick Leave</h4>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-gray-600 mb-1">Used</p>
                <p className="text-2xl font-bold text-red-600">{profile?.sickLeaveTaken || 0}</p>
                <p className="text-xs text-gray-500">days</p>
              </div>
              <div>
                <p className="text-xs text-gray-600 mb-1">Remaining</p>
                <p className="text-2xl font-bold text-blue-600">{(profile?.sickLeaveBalance || 0) - (profile?.sickLeaveTaken || 0)}</p>
                <p className="text-xs text-gray-500">days</p>
              </div>
              <div>
                <p className="text-xs text-gray-600 mb-1">Total</p>
                <p className="text-2xl font-bold text-gray-900">{profile?.sickLeaveBalance || 0}</p>
                <p className="text-xs text-gray-500">days</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
