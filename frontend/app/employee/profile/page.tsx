"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";

export default function EmployeeProfilePage() {
  const [profile, setProfile] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const p = await apiClient.getProfile();
        setProfile(p);
        setName(p.name || "");
        setEmail(p.email || "");
        setPhone(p.phone || "");
      } catch (e: any) {
        console.error(e);
      }
    })();
  }, []);

  const handleSave = async () => {
    try {
      setSaving(true);
      const res = await apiClient.updateEmployeeProfile({ name, email, phone });
      setProfile(res.user);
      alert("Profile updated");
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

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
      <h2 className="text-2xl font-bold text-gray-900 mb-6">My Profile</h2>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div>
          <label className="block text-sm text-gray-600 mb-1">Name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2" />
        </div>
        <div>
          <label className="block text-sm text-gray-600 mb-1">Email</label>
          <input value={email} onChange={(e) => setEmail(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2" />
        </div>
        <div>
          <label className="block text-sm text-gray-600 mb-1">Phone</label>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2" />
        </div>
      </div>
      <div className="mt-6">
        <button onClick={handleSave} disabled={saving} className="px-4 py-2 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white rounded-lg">
          {saving ? "Saving…" : "Save Changes"}
        </button>
      </div>
    </div>
  );
}
