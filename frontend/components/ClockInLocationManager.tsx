import { useState } from "react";
import { reverseGeocode } from "../utils/reverseGeocode";
import dynamic from "next/dynamic";
const MapboxPicker = dynamic(() => import("../app/dashboard/company-info/MapboxPicker"), { ssr: false });

export interface ClockInLocation {
  id?: string | number;
  name?: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  enabled: boolean;
}

interface Props {
  locations: ClockInLocation[];
  onAdd: (loc: Omit<ClockInLocation, "id">) => void;
  onDelete: (id: string | number) => void;
  onToggle: (id: string | number, enabled: boolean) => void;
  onUpdate: (id: string | number, updated: Omit<ClockInLocation, "id">) => void;
}

export default function ClockInLocationManager({ locations, onAdd, onDelete, onToggle, onUpdate }: Props) {
  const [adding, setAdding] = useState(false);
  const [newLoc, setNewLoc] = useState<Omit<ClockInLocation, "id">>({
    name: "",
    latitude: 0,
    longitude: 0,
    radiusMeters: 100,
    enabled: true,
  });
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | number | null>(null);
  const [editLoc, setEditLoc] = useState<Omit<ClockInLocation, "id"> | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-gray-900">Clock-In Locations</h3>
        <button
          className="px-4 py-2 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white rounded-lg font-medium shadow hover:from-[#e6b42b] hover:to-[#ffe55c]"
          onClick={() => setAdding((v) => !v)}
        >
          {adding ? "Cancel" : "Add Location"}
        </button>
      </div>
      {adding && (
        <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Location Name</label>
            <input
              type="text"
              value={newLoc.name}
              onChange={e => setNewLoc({ ...newLoc, name: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
              placeholder="e.g. Nairobi HQ, Kisumu Branch"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Location (Map)</label>
            <MapboxPicker
              accessToken="pk.eyJ1IjoibW5ndWdpIiwiYSI6ImNtZDdidWowYTBmbHIya3IwNHY1a2swcTMifQ.R6sixuH45tr9wXQG-Rn3hw"
              latitude={newLoc.latitude}
              longitude={newLoc.longitude}
              onLocationChange={async (lat, lng) => {
                setNewLoc(prev => ({ ...prev, latitude: lat, longitude: lng }));
                // Only auto-fill if name is empty or default
                if (!newLoc.name || newLoc.name.trim() === "" || newLoc.name.startsWith("Lat:")) {
                  const place = await reverseGeocode(lat, lng);
                  if (place) setNewLoc(prev => ({ ...prev, name: place }));
                }
              }}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Allowed Radius (meters)</label>
            <input
              type="number"
              value={newLoc.radiusMeters}
              onChange={e => setNewLoc({ ...newLoc, radiusMeters: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
              min={10}
              max={1000}
            />
          </div>
          {error && <div className="text-red-600 text-sm">{error}</div>}
          <button
            className="mt-2 px-4 py-2 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white rounded-lg font-medium shadow hover:from-[#e6b42b] hover:to-[#ffe55c]"
            onClick={() => {
              if (!newLoc.name || newLoc.name.trim() === "") {
                setError("Location name is required.");
                return;
              }
              setError(null);
              onAdd(newLoc);
              setAdding(false);
              setNewLoc({ name: "", latitude: 0, longitude: 0, radiusMeters: 100, enabled: true });
            }}
          >
            Save Location
          </button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="min-w-full bg-white border border-gray-200 rounded-xl">
          <thead>
            <tr>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Name</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Latitude</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Longitude</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Radius (m)</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Enabled</th>
              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody>
            {locations.length === 0 && (
              <tr>
                <td colSpan={6} className="text-gray-500 text-sm px-4 py-2 text-center">No clock-in locations set.</td>
              </tr>
            )}
            {locations.map((loc) => (
              <tr key={loc.id || `${loc.latitude},${loc.longitude}`}
                className="border-t border-gray-100">
                {editingId === loc.id ? (
                  <>
                    <td className="px-4 py-2">
                      <input
                        type="text"
                        value={editLoc?.name || ""}
                        onChange={e => setEditLoc({ ...editLoc!, name: e.target.value })}
                        className="w-full px-2 py-1 border border-gray-300 rounded"
                      />
                    </td>
                    <td className="px-4 py-2" colSpan={2}>
                      <MapboxPicker
                        accessToken="pk.eyJ1IjoibW5ndWdpIiwiYSI6ImNtZDdidWowYTBmbHIya3IwNHY1a2swcTMifQ.R6sixuH45tr9wXQG-Rn3hw"
                        latitude={editLoc?.latitude || 0}
                        longitude={editLoc?.longitude || 0}
                        onLocationChange={async (lat, lng) => {
                          setEditLoc(prev => prev ? { ...prev, latitude: lat, longitude: lng } : null);
                          if (editLoc && (!editLoc.name || editLoc.name.trim() === "" || editLoc.name.startsWith("Lat:"))) {
                            const place = await reverseGeocode(lat, lng);
                            if (place) setEditLoc(prev => prev ? { ...prev, name: place } : null);
                          }
                        }}
                      />
                      <div className="text-xs text-gray-500 mt-1">Lat: {editLoc?.latitude}, Lng: {editLoc?.longitude}</div>
                    </td>
                    <td className="px-4 py-2">
                      <input
                        type="number"
                        value={editLoc?.radiusMeters || 100}
                        onChange={e => setEditLoc({ ...editLoc!, radiusMeters: Number(e.target.value) })}
                        className="w-full px-2 py-1 border border-gray-300 rounded"
                        min={10}
                        max={1000}
                      />
                    </td>
                    <td className="px-4 py-2">
                      <input
                        type="checkbox"
                        checked={editLoc?.enabled || false}
                        onChange={e => setEditLoc({ ...editLoc!, enabled: e.target.checked })}
                      />
                    </td>
                    <td className="px-4 py-2 space-x-2">
                      <button
                        className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200"
                        onClick={() => {
                          if (!editLoc?.name || editLoc.name.trim() === "") {
                            setError("Location name is required.");
                            return;
                          }
                          setError(null);
                          if (typeof loc.id !== 'undefined') {
                            // Call onUpdate for in-place update
                            onUpdate(loc.id, editLoc);
                          }
                          setEditingId(null);
                          setEditLoc(null);
                        }}
                      >Save</button>
                      <button
                        className="px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded hover:bg-gray-200"
                        onClick={() => {
                          setEditingId(null);
                          setEditLoc(null);
                        }}
                      >Cancel</button>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-4 py-2">{loc.name || "Unnamed Location"}</td>
                    <td className="px-4 py-2">{loc.latitude}</td>
                    <td className="px-4 py-2">{loc.longitude}</td>
                    <td className="px-4 py-2">{loc.radiusMeters}</td>
                    <td className="px-4 py-2">
                      <input
                        type="checkbox"
                        checked={loc.enabled}
                        onChange={e => onToggle(loc.id!, e.target.checked)}
                        className="form-checkbox h-5 w-5 text-[#e6b42b]"
                      />
                    </td>
                    <td className="px-4 py-2 space-x-2">
                      <button
                        className="px-2 py-1 text-xs bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
                        onClick={() => {
                          setEditingId(loc.id!);
                          setEditLoc({
                            name: loc.name || "",
                            latitude: loc.latitude,
                            longitude: loc.longitude,
                            radiusMeters: loc.radiusMeters,
                            enabled: loc.enabled,
                          });
                        }}
                      >Edit</button>
                      <button
                        className="px-2 py-1 text-xs bg-red-100 text-red-700 rounded hover:bg-red-200"
                        onClick={() => onDelete(loc.id!)}
                      >Delete</button>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {error && <div className="text-red-600 text-sm mt-2">{error}</div>}
      </div>
    </div>
  );
}
