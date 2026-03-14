import { useState } from "react";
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
}

export default function ClockInLocationManager({ locations, onAdd, onDelete, onToggle }: Props) {
  const [adding, setAdding] = useState(false);
  const [newLoc, setNewLoc] = useState<Omit<ClockInLocation, "id">>({
    name: "",
    latitude: 0,
    longitude: 0,
    radiusMeters: 100,
    enabled: true,
  });
  const [error, setError] = useState<string | null>(null);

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
              onLocationChange={(lat, lng) => setNewLoc({ ...newLoc, latitude: lat, longitude: lng })}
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
      <div className="space-y-3">
        {locations.length === 0 && <div className="text-gray-500 text-sm">No clock-in locations set.</div>}
        {locations.map((loc) => (
          <div key={loc.id || `${loc.latitude},${loc.longitude}`}
            className="flex items-center gap-4 p-4 bg-white border border-gray-200 rounded-xl shadow-sm">
            <div className="flex-1">
              <div className="font-semibold text-gray-900">{loc.name || "Unnamed Location"}</div>
              <div className="text-xs text-gray-500">Lat: {loc.latitude}, Lng: {loc.longitude}, Radius: {loc.radiusMeters}m</div>
            </div>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <span className="text-xs text-gray-600">Enabled</span>
              <input
                type="checkbox"
                checked={loc.enabled}
                onChange={e => onToggle(loc.id!, e.target.checked)}
                className="form-checkbox h-5 w-5 text-[#e6b42b]"
              />
            </label>
            <button
              className="ml-2 px-3 py-1 text-xs bg-red-100 text-red-700 rounded hover:bg-red-200"
              onClick={() => onDelete(loc.id!)}
            >
              Delete
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
