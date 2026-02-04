import React, { useRef, useEffect } from "react";
import 'mapbox-gl/dist/mapbox-gl.css';
import mapboxgl from "mapbox-gl";

interface MapboxPickerProps {
  accessToken: string;
  latitude: number | null;
  longitude: number | null;
  onLocationChange: (lat: number, lng: number) => void;
}


const MapboxPicker: React.FC<MapboxPickerProps> = ({ accessToken, latitude, longitude, onLocationChange }) => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markerRef = useRef<mapboxgl.Marker | null>(null);

  useEffect(() => {
    mapboxgl.accessToken = accessToken;
    if (!mapContainer.current) return;
    if (mapRef.current) return;

    mapRef.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: "mapbox://styles/mapbox/streets-v11",
      center: [longitude || 36.8219, latitude || -1.2921],
      zoom: 13,
    });

    mapRef.current.on("click", (e) => {
      const { lng, lat } = e.lngLat;
      if (markerRef.current) {
        markerRef.current.setLngLat([lng, lat]);
      } else {
        markerRef.current = new mapboxgl.Marker().setLngLat([lng, lat]).addTo(mapRef.current!);
      }
      onLocationChange(lat, lng);
    });

    // Set initial marker if coordinates are provided
    if (latitude && longitude) {
      markerRef.current = new mapboxgl.Marker().setLngLat([longitude, latitude]).addTo(mapRef.current);
    }

    return () => {
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [accessToken]);

  // Update marker if props change
  useEffect(() => {
    if (mapRef.current && latitude && longitude) {
      if (markerRef.current) {
        markerRef.current.setLngLat([longitude, latitude]);
      } else {
        markerRef.current = new mapboxgl.Marker().setLngLat([longitude, latitude]).addTo(mapRef.current);
      }
      mapRef.current.setCenter([longitude, latitude]);
    }
  }, [latitude, longitude]);

  // Handler for geolocation
  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by your browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        if (mapRef.current) {
          mapRef.current.setCenter([lng, lat]);
          if (markerRef.current) {
            markerRef.current.setLngLat([lng, lat]);
          } else {
            markerRef.current = new mapboxgl.Marker().setLngLat([lng, lat]).addTo(mapRef.current);
          }
        }
        onLocationChange(lat, lng);
      },
      (error) => {
        alert("Unable to retrieve your location.");
      }
    );
  };

  return (
    <div style={{ width: "100%", marginBottom: 16 }}>
      <div ref={mapContainer} style={{ width: "100%", height: 300, borderRadius: 8, marginBottom: 8 }} />
      <button
        type="button"
        onClick={handleUseCurrentLocation}
        style={{ padding: "8px 16px", background: "#e6b42b", color: "#222", borderRadius: 6, border: "none", cursor: "pointer" }}
      >
        Use Current Location
      </button>
    </div>
  );
};

export default MapboxPicker;
