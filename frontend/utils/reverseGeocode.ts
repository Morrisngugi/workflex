// utils/reverseGeocode.ts
// Simple utility to fetch a place name from latitude/longitude using Mapbox API

export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  const accessToken = "pk.eyJ1IjoibW5ndWdpIiwiYSI6ImNtZDdidWowYTBmbHIya3IwNHY1a2swcTMifQ.R6sixuH45tr9wXQG-Rn3hw";
  const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${accessToken}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.features && data.features.length > 0) {
      return data.features[0].place_name;
    }
    return null;
  } catch {
    return null;
  }
}
