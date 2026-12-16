type CompanyAttendanceLocation = {
  name?: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  enabled: boolean;
};

type GeofenceFailure = {
  allowed: false;
  status: 400 | 403;
  body: {
    message: string;
    distance?: number;
    allowedRadius?: number;
  };
};

type GeofenceResult = { allowed: true } | GeofenceFailure;

const SELF_SERVICE_ATTENDANCE_ROLES = new Set([
  'employee',
  'department_head',
  'hr_manager',
  'hr_officer',
  'ceo',
  'managing_director',
  'cfo',
  'finance_manager',
  'accountant',
  'payroll_officer'
]);

const EARTH_RADIUS_METERS = 6_371_000;

function isValidCoordinatePair(latitude: unknown, longitude: unknown): boolean {
  return typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180;
}

function isValidLocation(location: unknown): location is CompanyAttendanceLocation {
  if (typeof location !== 'object' || location === null || Array.isArray(location)) {
    return false;
  }

  const candidate = location as Record<string, unknown>;
  return candidate.enabled === true &&
    isValidCoordinatePair(candidate.latitude, candidate.longitude) &&
    typeof candidate.radiusMeters === 'number' &&
    Number.isFinite(candidate.radiusMeters) &&
    candidate.radiusMeters >= 10 &&
    candidate.radiusMeters <= 1000 &&
    (candidate.name === undefined || typeof candidate.name === 'string');
}

export function isSelfServiceAttendanceRole(role: string): boolean {
  return SELF_SERVICE_ATTENDANCE_ROLES.has(role);
}

export function validateClockInLocations(locations: unknown): string | null {
  if (!Array.isArray(locations)) {
    return 'Clock-in locations must be provided as a list.';
  }

  const hasInvalidLocation = locations.some(location => {
    if (typeof location !== 'object' || location === null || Array.isArray(location)) {
      return true;
    }

    const candidate = location as Record<string, unknown>;
    return !isValidCoordinatePair(candidate.latitude, candidate.longitude) ||
      typeof candidate.radiusMeters !== 'number' ||
      !Number.isFinite(candidate.radiusMeters) ||
      candidate.radiusMeters < 10 ||
      candidate.radiusMeters > 1000 ||
      typeof candidate.enabled !== 'boolean' ||
      (candidate.name !== undefined && typeof candidate.name !== 'string');
  });

  return hasInvalidLocation
    ? 'Each clock-in location requires valid coordinates, an enabled status, and a radius from 10 to 1,000 metres.'
    : null;
}

function haversineDistanceMeters(
  latitude: number,
  longitude: number,
  location: CompanyAttendanceLocation
): number {
  const latitudeDifference = (latitude - location.latitude) * Math.PI / 180;
  const longitudeDifference = (longitude - location.longitude) * Math.PI / 180;
  const haversine =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(location.latitude * Math.PI / 180) *
      Math.cos(latitude * Math.PI / 180) *
      Math.sin(longitudeDifference / 2) ** 2;
  const centralAngle = 2 * Math.atan2(
    Math.sqrt(Math.min(1, Math.max(0, haversine))),
    Math.sqrt(Math.min(1, Math.max(0, 1 - haversine)))
  );
  return EARTH_RADIUS_METERS * centralAngle;
}

export function validateAttendanceGeofence(
  locations: unknown,
  latitude: unknown,
  longitude: unknown,
  action: 'check-in' | 'check-out'
): GeofenceResult {
  const activeLocations = Array.isArray(locations)
    ? locations.filter(isValidLocation)
    : [];

  if (activeLocations.length === 0) {
    return {
      allowed: false,
      status: 403,
      body: {
        message: 'No valid active company attendance locations are configured. Please contact HR.'
      }
    };
  }

  if (latitude === undefined || latitude === null || longitude === undefined || longitude === null) {
    return {
      allowed: false,
      status: 400,
      body: { message: `Location coordinates are required for ${action}.` }
    };
  }

  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !isValidCoordinatePair(latitude, longitude)
  ) {
    return {
      allowed: false,
      status: 400,
      body: { message: `Valid latitude and longitude coordinates are required for ${action}.` }
    };
  }

  let closestLocation: CompanyAttendanceLocation | null = null;
  let closestDistance = Infinity;
  let closestBoundaryDistance = Infinity;

  for (const location of activeLocations) {
    const distance = haversineDistanceMeters(latitude, longitude, location);
    if (distance <= location.radiusMeters) {
      return { allowed: true };
    }

    const boundaryDistance = distance - location.radiusMeters;
    if (boundaryDistance < closestBoundaryDistance) {
      closestBoundaryDistance = boundaryDistance;
      closestDistance = distance;
      closestLocation = location;
    }
  }

  return {
    allowed: false,
    status: 403,
    body: {
      message: closestLocation
        ? `You are ${Math.round(Math.max(0, closestDistance - closestLocation.radiusMeters))}m outside the allowed clock-in location (${closestLocation.name || 'Office'}). Please move closer to the office.`
        : 'You are outside the allowed clock-in locations. Please move closer to the office.',
      distance: closestLocation
        ? Math.round(closestDistance)
        : undefined,
      allowedRadius: closestLocation?.radiusMeters
    }
  };
}
