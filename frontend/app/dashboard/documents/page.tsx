"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api";

interface Document {
  id: number;
  employeeName: string;
  title: string;
  type: string;
  uploadDate: string;
  size: string;
  url: string;
}

const documentCategories = ["All", "Identity", "Contract", "Certificate", "Tax", "Banking", "Other"];

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    loadDocuments();
  }, []);

  const loadDocuments = async () => {
    try {
      setLoading(true);
      // TODO: Replace with actual API call when backend is ready
      // const data = await apiClient.getDocuments();
      // setDocuments(data);
      
      // Mock data for now
      setDocuments([
        {
          id: 1,
          employeeName: "John Doe",
          title: "National ID",
          type: "Identity",
          uploadDate: "Jan 15, 2026",
          size: "245 KB",
          url: "/uploads/documents/id_123.pdf"
        },
        {
          id: 2,
          employeeName: "John Doe",
          title: "KRA PIN Certificate",
          type: "Tax",
          uploadDate: "Jan 15, 2026",
          size: "180 KB",
          url: "/uploads/documents/kra_123.pdf"
        },
        {
          id: 3,
          employeeName: "Jane Smith",
          title: "Employment Contract",
          type: "Contract",
          uploadDate: "Jan 10, 2026",
          size: "1.2 MB",
          url: "/uploads/documents/contract_456.pdf"
        },
        {
          id: 4,
          employeeName: "Mike Johnson",
          title: "Degree Certificate",
          type: "Certificate",
          uploadDate: "Jan 8, 2026",
          size: "890 KB",
          url: "/uploads/documents/cert_789.pdf"
        },
      ]);
    } catch (error) {
      console.error("Failed to load documents:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    
    try {
      setUploading(true);
      // TODO: Implement document upload
      alert("Document upload will be implemented with the backend API");
    } catch (error) {
      console.error("Failed to upload document:", error);
      alert("Failed to upload document. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const filteredDocuments = selectedCategory === "All" 
    ? documents 
    : documents.filter(doc => doc.type === selectedCategory);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#f8f9fa] to-[#e9ecef] flex items-center justify-center">
        <div className="text-lg font-medium text-gray-600">Loading documents...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#f8f9fa] to-[#e9ecef] p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Employee Documents</h1>
            <p className="text-gray-600 mt-1">Manage and organize employee documents</p>
          </div>
          <label className="cursor-pointer px-6 py-2.5 bg-gradient-to-r from-[#f4c430] to-[#e6b42b] text-gray-900 font-semibold rounded-lg hover:shadow-lg transition-all inline-flex items-center gap-2">
            <input
              type="file"
              accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
              onChange={handleUpload}
              className="hidden"
              disabled={uploading}
              multiple
            />
            <span className="text-xl">📁</span>
            {uploading ? "Uploading..." : "Upload Documents"}
          </label>
        </div>

        {/* Category Filter */}
        <div className="flex gap-3 mb-6 flex-wrap">
          {documentCategories.map((category) => (
            <button
              key={category}
              onClick={() => setSelectedCategory(category)}
              className={`px-4 py-2 rounded-lg font-medium transition-all ${
                selectedCategory === category
                  ? 'bg-gradient-to-r from-[#f4c430] to-[#e6b42b] text-gray-900 shadow-md'
                  : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              {category}
              {category === "All" && ` (${documents.length})`}
            </button>
          ))}
        </div>

        {/* Documents Grid */}
        {filteredDocuments.length === 0 ? (
          <div className="bg-white rounded-2xl shadow-sm p-12 text-center border border-gray-100">
            <div className="text-6xl mb-4">📄</div>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">No Documents Yet</h2>
            <p className="text-gray-600 mb-6">
              {selectedCategory === "All" 
                ? "Upload your first document to get started" 
                : `No ${selectedCategory} documents found`}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredDocuments.map((doc) => (
              <div
                key={doc.id}
                className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100 hover:shadow-md transition-shadow"
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="w-12 h-12 bg-gradient-to-br from-[#f4c430] to-[#e6b42b] rounded-lg flex items-center justify-center text-2xl">
                    📄
                  </div>
                  <span className="px-3 py-1 bg-blue-100 text-blue-700 text-xs font-semibold rounded-full">
                    {doc.type}
                  </span>
                </div>
                
                <h3 className="text-lg font-semibold text-gray-900 mb-2">{doc.title}</h3>
                <p className="text-sm text-gray-600 mb-4">
                  <span className="font-medium">Employee:</span> {doc.employeeName}
                </p>
                
                <div className="flex items-center justify-between text-sm text-gray-500 mb-4">
                  <span>{doc.uploadDate}</span>
                  <span>{doc.size}</span>
                </div>
                
                <div className="flex gap-2">
                  <button className="flex-1 px-4 py-2 bg-gradient-to-r from-[#f4c430] to-[#e6b42b] text-gray-900 font-semibold rounded-lg hover:shadow-md transition-all">
                    View
                  </button>
                  <button className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors">
                    ⬇
                  </button>
                  <button className="px-4 py-2 border border-red-300 rounded-lg text-red-600 hover:bg-red-50 transition-colors">
                    🗑
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mt-8">
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100">
            <div className="text-3xl font-bold text-gray-900">{documents.length}</div>
            <div className="text-sm text-gray-600 mt-1">Total Documents</div>
          </div>
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100">
            <div className="text-3xl font-bold text-gray-900">
              {documents.filter(d => d.type === "Identity").length}
            </div>
            <div className="text-sm text-gray-600 mt-1">Identity Documents</div>
          </div>
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100">
            <div className="text-3xl font-bold text-gray-900">
              {documents.filter(d => d.type === "Contract").length}
            </div>
            <div className="text-sm text-gray-600 mt-1">Contracts</div>
          </div>
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-gray-100">
            <div className="text-3xl font-bold text-gray-900">
              {(documents.reduce((sum, d) => sum + parseFloat(d.size.replace(/[^\d.]/g, '')), 0) / 1000).toFixed(1)} MB
            </div>
            <div className="text-sm text-gray-600 mt-1">Total Size</div>
          </div>
        </div>
      </div>
    </div>
  );
}
