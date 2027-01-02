import React, { useEffect, useRef, useState, useMemo } from 'react';
import L from 'leaflet';
import {
  School,
  Application,
  StudentProfile,
  AddressData,
  PathwayType,
  VerificationStatus,
} from '../../types/sipma';
import { formatDistanceIndonesian, formatCoordinates, calculateHaversineDistance } from '../../utils/geo';
import {
  MapPin,
  Layers,
  Search,
  Filter,
  Users,
  Compass,
  CheckCircle2,
  AlertTriangle,
  Info,
  Maximize2,
  RotateCcw,
  Sliders,
  ExternalLink,
  Activity,
  ChevronDown,
  X,
} from 'lucide-react';
import { storageService } from '../../services/storageService';

interface Props {
  school: School;
  schools?: School[];
  applications: Application[];
  students: Record<string, StudentProfile>;
  addresses?: Record<string, AddressData>;
  onSelectApplicant?: (regNumber: string) => void;
}

const isValidCoord = (lat?: number | null, lon?: number | null): boolean => {
  return (
    lat !== undefined &&
    lat !== null &&
    !isNaN(Number(lat)) &&
    lon !== undefined &&
    lon !== null &&
    !isNaN(Number(lon)) &&
    !(Number(lat) === 0 && Number(lon) === 0)
  );
};

export const ApplicantDistributionMap: React.FC<Props> = ({
  school,
  schools,
  applications,
  students,
  addresses,
  onSelectApplicant,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);
  const schoolsGroupRef = useRef<L.LayerGroup | null>(null);
  const zoningGroupRef = useRef<L.LayerGroup | null>(null);
  const schoolMarkersMapRef = useRef<Map<string, L.Marker>>(new Map());
  const zoningCirclesRef = useRef<Array<{ primary: L.Circle; secondary: L.Circle }>>([]);

  // Filters and map state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSchoolFilter, setSelectedSchoolFilter] = useState<string>('all');
  const [selectedPathway, setSelectedPathway] = useState<string>('all');
  const [selectedZoningFilter, setSelectedZoningFilter] = useState<'all' | 'inside' | 'outside'>('all');
  const [selectedVerificationFilter, setSelectedVerificationFilter] = useState<string>('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all');
  const [tileLayerType, setTileLayerType] = useState<'streets' | 'satellite' | 'terrain'>('streets');
  const [showZoningRadius, setShowZoningRadius] = useState(true);
  const [showRadiusConcentric, setShowRadiusConcentric] = useState(true);
  const [activeApplicant, setActiveApplicant] = useState<Application | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const isRegionalMode = Boolean(schools && schools.length > 0);

  // Fallback primary school reference
  const safeSchool: School = useMemo(() => {
    return (
      school ||
      (schools && schools[0]) ||
      storageService.getSchools()[0] || {
        school_id: '',
        npsn: '',
        school_name: 'Madrasah',
        level: 'MI',
        status: 'active',
        address: '-',
        village: '',
        district: '',
        city: '',
        province: '',
        latitude: -6.964,
        longitude: 109.056,
        radius_zonasi_km: 1,
        zoning_radius_km: 1,
        quota_total: 0,
        quota_zonasi: 0,
        quota_afirmasi: 0,
        quota_prestasi: 0,
        quota_mutasi: 0,
      }
    );
  }, [school, schools]);

  // All schools to display on the map (all registered schools in regional mode, single school otherwise)
  const allManagedSchools: School[] = useMemo(() => {
    if (isRegionalMode && schools) {
      return schools;
    }
    return [safeSchool];
  }, [isRegionalMode, schools, safeSchool]);

  const schoolsById = useMemo(() => {
    const map = new Map<string, School>();
    allManagedSchools.forEach((s) => {
      if (s.school_id) map.set(s.school_id, s);
    });
    return map;
  }, [allManagedSchools]);

  // Schools currently visible after optional school filter
  const visibleSchools = useMemo(() => {
    if (!isRegionalMode || selectedSchoolFilter === 'all') {
      return allManagedSchools;
    }
    const found = allManagedSchools.filter((s) => s.school_id === selectedSchoolFilter);
    return found.length > 0 ? found : allManagedSchools;
  }, [isRegionalMode, allManagedSchools, selectedSchoolFilter]);

  const getSchoolForApp = (app: Application): School => {
    if (app.school_id && schoolsById.has(app.school_id)) {
      return schoolsById.get(app.school_id) as School;
    }
    return safeSchool;
  };

  const getSchoolRadiusKm = (s: School): number => {
    return Number(s.zoning_radius_km || s.radius_zonasi_km || 5);
  };

  // Scope applications: all registered schools in regional mode (with optional school filter), single school otherwise
  const schoolScopedApplicants = useMemo(() => {
    if (isRegionalMode) {
      if (selectedSchoolFilter !== 'all') {
        return applications.filter((app) => app.school_id === selectedSchoolFilter);
      }
      return applications;
    }
    if (!safeSchool?.school_id) return [];
    return applications.filter((app) => app.school_id === safeSchool.school_id);
  }, [isRegionalMode, selectedSchoolFilter, applications, safeSchool?.school_id]);

  // Exact distance calculation relative to the applicant's target madrasah
  const getApplicantDistanceKm = (app: Application): number => {
    const targetSchool = getSchoolForApp(app);
    if (
      isValidCoord(app.latitude, app.longitude) &&
      isValidCoord(targetSchool.latitude, targetSchool.longitude)
    ) {
      return calculateHaversineDistance(
        Number(app.latitude),
        Number(app.longitude),
        Number(targetSchool.latitude),
        Number(targetSchool.longitude)
      );
    }
    return app.distance_km ?? 999;
  };

  const isAppInsideZoning = (app: Application): boolean => {
    const targetSchool = getSchoolForApp(app);
    const radius = getSchoolRadiusKm(targetSchool);
    return getApplicantDistanceKm(app) <= radius;
  };

  // Category counts and quick selection for single filter box
  const pathwayCounts = useMemo(() => {
    const counts = { zonasi: 0, afirmasi: 0, prestasi: 0, mutasi: 0 };
    schoolScopedApplicants.forEach((a) => {
      if (a.pathway in counts) {
        counts[a.pathway as keyof typeof counts]++;
      }
    });
    return counts;
  }, [schoolScopedApplicants]);

  const { verifiedCount, unverifiedCount } = useMemo(() => {
    let ver = 0;
    let unver = 0;
    schoolScopedApplicants.forEach((a) => {
      if (a.verification_status === 'terverifikasi') ver++;
      else unver++;
    });
    return { verifiedCount: ver, unverifiedCount: unver };
  }, [schoolScopedApplicants]);

  const activeCategoryFilter = useMemo(() => {
    if (selectedSchoolFilter !== 'all') return `school:${selectedSchoolFilter}`;
    if (selectedPathway !== 'all') return `pathway:${selectedPathway}`;
    if (selectedZoningFilter !== 'all') return `zoning:${selectedZoningFilter}`;
    if (selectedVerificationFilter !== 'all') return `verification:${selectedVerificationFilter}`;
    if (tileLayerType !== 'streets') return `layer:${tileLayerType}`;
    if (!showZoningRadius) return 'radius:inactive';
    return 'all';
  }, [selectedSchoolFilter, selectedPathway, selectedZoningFilter, selectedVerificationFilter, tileLayerType, showZoningRadius]);

  const handleCategorySelect = (val: string) => {
    if (val === 'all') {
      setSelectedSchoolFilter('all');
      setSelectedPathway('all');
      setSelectedZoningFilter('all');
      setSelectedVerificationFilter('all');
      setTileLayerType('streets');
      setShowZoningRadius(true);
      return;
    }

    if (val.startsWith('school:')) {
      setSelectedSchoolFilter(val.replace('school:', ''));
    } else if (val.startsWith('pathway:')) {
      setSelectedPathway(val.replace('pathway:', ''));
      setSelectedZoningFilter('all');
      setSelectedVerificationFilter('all');
    } else if (val.startsWith('zoning:')) {
      setSelectedZoningFilter(val.replace('zoning:', '') as 'inside' | 'outside');
      setSelectedPathway('all');
      setSelectedVerificationFilter('all');
    } else if (val.startsWith('verification:')) {
      setSelectedVerificationFilter(val.replace('verification:', ''));
      setSelectedPathway('all');
      setSelectedZoningFilter('all');
    } else if (val.startsWith('layer:')) {
      setTileLayerType(val.replace('layer:', '') as 'streets' | 'satellite' | 'terrain');
    } else if (val === 'radius:active') {
      setShowZoningRadius(true);
    } else if (val === 'radius:inactive') {
      setShowZoningRadius(false);
    }
  };

  const handleResetFilters = () => {
    setSelectedSchoolFilter('all');
    setSelectedPathway('all');
    setSelectedZoningFilter('all');
    setSelectedVerificationFilter('all');
    setSelectedStatusFilter('all');
    setTileLayerType('streets');
    setShowZoningRadius(true);
    setSearchQuery('');
  };

  const zoningRadiusKm =
    isRegionalMode && selectedSchoolFilter !== 'all' && schoolsById.has(selectedSchoolFilter)
      ? getSchoolRadiusKm(schoolsById.get(selectedSchoolFilter) as School)
      : getSchoolRadiusKm(safeSchool);

  // Filter applications specifically for this madrasah
  const filteredApplicants = useMemo(() => {
    return schoolScopedApplicants.filter((app) => {
      // Must have valid coordinates
      if (
        app.latitude === undefined ||
        app.latitude === null ||
        isNaN(app.latitude) ||
        app.longitude === undefined ||
        app.longitude === null ||
        isNaN(app.longitude) ||
        (app.latitude === 0 && app.longitude === 0)
      ) {
        return false;
      }

      const student = students[app.registration_number];
      const name = (student?.name || '').toLowerCase();
      const reg = (app.registration_number || '').toLowerCase();
      const q = searchQuery.toLowerCase().trim();

      if (q && !name.includes(q) && !reg.includes(q)) {
        return false;
      }

      if (selectedPathway !== 'all' && app.pathway !== selectedPathway) {
        return false;
      }

      if (selectedVerificationFilter !== 'all' && app.verification_status !== selectedVerificationFilter) {
        return false;
      }

      if (selectedStatusFilter !== 'all' && app.final_status !== selectedStatusFilter) {
        return false;
      }

      const isInside = isAppInsideZoning(app);
      if (selectedZoningFilter === 'inside' && !isInside) {
        return false;
      }
      if (selectedZoningFilter === 'outside' && isInside) {
        return false;
      }

      return true;
    });
  }, [
    schoolScopedApplicants,
    students,
    searchQuery,
    selectedPathway,
    selectedVerificationFilter,
    selectedStatusFilter,
    selectedZoningFilter,
    zoningRadiusKm,
    schoolsById,
    safeSchool,
  ]);

  // Statistics calculation for zoning reach
  const stats = useMemo(() => {
    let validCoords = 0;
    let insideZoning = 0;
    let outsideZoning = 0;
    let nearestKm = Infinity;
    let furthestKm = 0;
    let avgDistanceKm = 0;
    let totalDist = 0;

    schoolScopedApplicants.forEach((app) => {
      if (isValidCoord(app.latitude, app.longitude)) {
        validCoords++;
        const dist = getApplicantDistanceKm(app);
        totalDist += dist;
        if (isAppInsideZoning(app)) {
          insideZoning++;
        } else {
          outsideZoning++;
        }
        if (dist < nearestKm) nearestKm = dist;
        if (dist > furthestKm) furthestKm = dist;
      }
    });

    avgDistanceKm = validCoords > 0 ? totalDist / validCoords : 0;
    if (nearestKm === Infinity) nearestKm = 0;

    return {
      total: schoolScopedApplicants.length,
      mapped: validCoords,
      unmapped: schoolScopedApplicants.length - validCoords,
      insideZoning,
      outsideZoning,
      zoningReachPercent: validCoords > 0 ? Math.round((insideZoning / validCoords) * 100) : 0,
      nearestKm,
      furthestKm,
      avgDistanceKm: Math.round(avgDistanceKm * 10) / 10,
    };
  }, [schoolScopedApplicants, zoningRadiusKm]);

  // Initialize Map
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    if (mapInstanceRef.current) {
      try {
        mapInstanceRef.current.remove();
      } catch {
        // ignore
      }
      mapInstanceRef.current = null;
    }
    if ((container as any)._leaflet_id) {
      delete (container as any)._leaflet_id;
    }

    const schoolLat = safeSchool.latitude || -6.2655;
    const schoolLon = safeSchool.longitude || 106.7844;

    const map = L.map(container, {
      center: [schoolLat, schoolLon],
      zoom: 13,
      zoomControl: false,
    });

    // Add zoom control at bottom-right
    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // Default tile layer
    const getTileUrl = () => {
      if (tileLayerType === 'satellite') {
        return 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
      }
      if (tileLayerType === 'terrain') {
        return 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png';
      }
      return 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    };

    const tileAttribution =
      tileLayerType === 'satellite'
        ? '&copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community'
        : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

    const currentTileLayer = L.tileLayer(getTileUrl(), {
      maxZoom: 19,
      attribution: tileAttribution,
    }).addTo(map);

    // Layer groups for zoning circles, registered schools, and applicant markers
    const zoningGroup = L.layerGroup().addTo(map);
    zoningGroupRef.current = zoningGroup;

    const schoolsGroup = L.layerGroup().addTo(map);
    schoolsGroupRef.current = schoolsGroup;

    const markersGroup = L.layerGroup().addTo(map);
    markersGroupRef.current = markersGroup;

    mapInstanceRef.current = map;

    return () => {
      try {
        currentTileLayer.remove();
        map.remove();
      } catch {
        // ignore
      }
      mapInstanceRef.current = null;
      zoningGroupRef.current = null;
      schoolsGroupRef.current = null;
      markersGroupRef.current = null;
      schoolMarkersMapRef.current.clear();
      zoningCirclesRef.current = [];
      if (container && (container as any)._leaflet_id) {
        delete (container as any)._leaflet_id;
      }
    };
  }, [tileLayerType]);

  // Render all registered madrasah markers, zoning circles, and applicant pins
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersGroup = markersGroupRef.current;
    const schoolsGroup = schoolsGroupRef.current;
    const zoningGroup = zoningGroupRef.current;
    if (!map || !markersGroup || !schoolsGroup || !zoningGroup) return;

    markersGroup.clearLayers();
    schoolsGroup.clearLayers();
    zoningGroup.clearLayers();
    schoolMarkersMapRef.current.clear();
    zoningCirclesRef.current = [];

    const bounds = L.latLngBounds([]);
    let hasBounds = false;

    // 1. Plot ALL visible registered madrasah & their zoning circles
    visibleSchools.forEach((sch) => {
      const sLat = Number(sch.latitude);
      const sLon = Number(sch.longitude);
      if (!isValidCoord(sLat, sLon)) return;

      bounds.extend([sLat, sLon]);
      hasBounds = true;

      const sRadiusKm = getSchoolRadiusKm(sch);
      const schAppCount = applications.filter((a) => a.school_id === sch.school_id).length;

      const shortLabel = (sch.school_name || 'Madrasah')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

      const schoolBeaconHtml = isRegionalMode
        ? `
          <div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;cursor:pointer;">
            <div style="width:38px;height:38px;border-radius:10px;background:#06382b;border:2px solid #eab849;box-shadow:0 3px 10px rgba(0,0,0,0.32);display:flex;align-items:center;justify-content:center;color:#ffffff;font-size:17px;">
              🏛️
            </div>
            <div style="margin-top:3px;padding:1.5px 6px;border-radius:4px;background:#06382b;color:#fde68a;border:1px solid rgba(234,184,73,0.6);font-family:system-ui,-apple-system,sans-serif;font-size:10px;font-weight:700;white-space:nowrap;max-width:150px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 5px rgba(0,0,0,0.28);">
              ${shortLabel}
            </div>
          </div>
        `
        : `
          <div class="relative flex items-center justify-center">
            <div class="w-11 h-11 rounded-2xl bg-[#06382b] border-2 border-[#eab849] shadow-lg flex items-center justify-center text-white text-lg">
              🏛️
            </div>
          </div>
        `;

      const schoolIcon = L.divIcon({
        className: 'school-beacon-marker',
        html: schoolBeaconHtml,
        iconSize: isRegionalMode ? [150, 60] : [44, 44],
        iconAnchor: isRegionalMode ? [75, 19] : [22, 22],
        popupAnchor: [0, -20],
      });

      const schoolMarker = L.marker([sLat, sLon], {
        icon: schoolIcon,
        zIndexOffset: 1000,
      })
        .addTo(schoolsGroup)
        .bindPopup(
          `
          <div class="p-1.5 min-w-[215px] font-sans">
            <div class="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-900 mb-1">
              ${sch.level || 'Madrasah'} · Terdaftar
            </div>
            <h4 class="font-bold text-sm text-slate-900 leading-snug">${shortLabel}</h4>
            <p class="text-xs text-slate-600 mt-1 leading-relaxed">${[sch.address, sch.village, sch.district].filter(Boolean).join(', ') || '-'}</p>
            <div class="mt-2 pt-2 border-t border-slate-100 space-y-1 text-xs">
              <div class="flex items-center justify-between">
                <span class="text-slate-500">Radius Zonasi:</span>
                <span class="font-bold text-emerald-800">${sRadiusKm} km</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-500">Total Pendaftar:</span>
                <span class="font-bold text-slate-900">${schAppCount} murid</span>
              </div>
            </div>
            <div class="mt-1.5 text-[10px] text-slate-500 font-mono">
              ${formatCoordinates(sLat, sLon)}
            </div>
          </div>
          `,
          { maxWidth: 280 }
        );

      schoolMarkersMapRef.current.set(sch.school_id, schoolMarker);

      // Zoning radius circles for this madrasah
      const primary = L.circle([sLat, sLon], {
        radius: sRadiusKm * 1000,
        color: '#059669',
        fillColor: '#10b981',
        fillOpacity: showZoningRadius ? (isRegionalMode ? 0.08 : 0.12) : 0,
        opacity: showZoningRadius ? 0.9 : 0,
        weight: isRegionalMode ? 2 : 2.5,
        dashArray: '6, 6',
      }).addTo(zoningGroup);

      const secondary = L.circle([sLat, sLon], {
        radius: (sRadiusKm / 2) * 1000,
        color: '#0d9488',
        fillColor: '#14b8a6',
        fillOpacity: showZoningRadius && showRadiusConcentric ? 0.05 : 0,
        opacity: showZoningRadius && showRadiusConcentric ? 0.75 : 0,
        weight: 1.25,
        dashArray: '4, 4',
      }).addTo(zoningGroup);

      zoningCirclesRef.current.push({ primary, secondary });
    });

    // 2. Plot filtered student applicant markers (Google Maps style teardrop pins)
    filteredApplicants.forEach((app) => {
      if (!isValidCoord(app.latitude, app.longitude)) return;

      const appLat = Number(app.latitude);
      const appLon = Number(app.longitude);
      bounds.extend([appLat, appLon]);
      hasBounds = true;

      const targetSchool = getSchoolForApp(app);
      const student = students[app.registration_number];
      const applicantDist = getApplicantDistanceKm(app);
      const isInsideZoning = applicantDist <= getSchoolRadiusKm(targetSchool);

      let pinFill = '#059669';
      let pathwayCode = 'Z';
      let pathwayLabel = 'Zonasi';

      if (app.pathway === 'afirmasi') {
        pinFill = '#7C3AED';
        pathwayCode = 'A';
        pathwayLabel = 'Afirmasi';
      } else if (app.pathway === 'prestasi') {
        pinFill = '#D97706';
        pathwayCode = 'P';
        pathwayLabel = 'Prestasi';
      } else if (app.pathway === 'mutasi') {
        pinFill = '#1A73E8';
        pathwayCode = 'M';
        pathwayLabel = 'Mutasi';
      }

      const pinStroke = !isInsideZoning ? '#F43F5E' : '#FFFFFF';
      const isSelected = activeApplicant?.registration_number === app.registration_number;

      const markerHtml = `
        <div class="relative flex flex-col items-center group cursor-pointer transition-transform hover:scale-125 ${isSelected ? 'scale-125 z-50' : ''}" style="width:32px;height:44px;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.38));">
          <svg xmlns="http://www.w3.org/2000/svg" width="32" height="40" viewBox="0 0 38 48" fill="none" aria-hidden="true">
            <path d="M19 1.5C9.335 1.5 1.5 9.335 1.5 19c0 11.98 15.225 25.495 16.51 26.615a1.5 1.5 0 0 0 1.98 0C21.275 44.495 36.5 30.98 36.5 19 36.5 9.335 28.665 1.5 19 1.5Z" fill="${pinFill}" stroke="${pinStroke}" stroke-width="2.5"/>
            <circle cx="19" cy="18.5" r="9.5" fill="#FFFFFF"/>
            <text x="19" y="22.8" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="800" fill="${pinFill}">${pathwayCode}</text>
          </svg>
          ${
            !isInsideZoning
              ? '<span class="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 border border-white"></span>'
              : ''
          }
        </div>
      `;

      const markerIcon = L.divIcon({
        className: 'applicant-custom-marker',
        html: markerHtml,
        iconSize: [32, 44],
        iconAnchor: [16, 40],
        popupAnchor: [0, -38],
      });

      const marker = L.marker([appLat, appLon], {
        icon: markerIcon,
      }).addTo(markersGroup);

      const popupContent = `
        <div class="p-1.5 min-w-[220px] font-sans">
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="px-2 py-0.5 rounded text-[10px] font-bold ${
              isInsideZoning ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
            }">
              ${isInsideZoning ? '✓ Masuk Radius Zonasi' : '✕ Di Luar Radius'}
            </span>
            <span class="text-[10px] font-mono text-slate-500 font-semibold">${app.registration_number}</span>
          </div>

          <h4 class="font-extrabold text-sm text-slate-900 leading-snug">
            ${student?.name || 'Calon Murid'}
          </h4>
          <div class="text-[10px] text-emerald-700 font-semibold mt-0.5">${targetSchool.school_name}</div>

          <div class="mt-2 space-y-1 text-xs text-slate-600 bg-slate-50 p-2 rounded-xl border border-slate-200">
            <div class="flex justify-between">
              <span class="text-slate-500">Jalur:</span>
              <span class="font-bold text-slate-800 capitalize">${pathwayLabel}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Jarak ke Madrasah:</span>
              <span class="font-black ${isInsideZoning ? 'text-emerald-700' : 'text-rose-700'}">
                ${formatDistanceIndonesian(applicantDist)}
              </span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Verifikasi:</span>
              <span class="font-semibold capitalize ${
                app.verification_status === 'terverifikasi'
                  ? 'text-emerald-700'
                  : app.verification_status === 'ditolak'
                  ? 'text-rose-700'
                  : 'text-amber-700'
              }">${app.verification_status || 'menunggu'}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Hasil Seleksi:</span>
              <span class="font-bold uppercase ${
                app.final_status === 'lulus'
                  ? 'text-emerald-700'
                  : app.final_status === 'tidak_lulus'
                  ? 'text-rose-700'
                  : 'text-slate-700'
              }">${app.final_status || 'menunggu'}</span>
            </div>
          </div>

          <div class="mt-2 text-[10px] text-slate-400 font-mono">
            Koordinat: ${formatCoordinates(appLat, appLon)}
          </div>
        </div>
      `;

      marker.bindPopup(popupContent, { maxWidth: 290 });

      marker.on('click', () => {
        setActiveApplicant(app);
      });
    });

    if (hasBounds) {
      map.fitBounds(bounds.pad(0.18), { maxZoom: visibleSchools.length > 1 ? 14 : 15 });
    }
  }, [
    visibleSchools,
    filteredApplicants,
    applications,
    students,
    isRegionalMode,
    activeApplicant,
    showZoningRadius,
    showRadiusConcentric,
  ]);

  // Toggle zoning circle visibility without re-fitting bounds
  useEffect(() => {
    zoningCirclesRef.current.forEach(({ primary, secondary }) => {
      primary.setStyle({
        opacity: showZoningRadius ? 0.9 : 0,
        fillOpacity: showZoningRadius ? (isRegionalMode ? 0.08 : 0.12) : 0,
      });
      secondary.setStyle({
        opacity: showZoningRadius && showRadiusConcentric ? 0.75 : 0,
        fillOpacity: showZoningRadius && showRadiusConcentric ? 0.05 : 0,
      });
    });
  }, [showZoningRadius, showRadiusConcentric, isRegionalMode]);

  // Recenter map to all visible madrasah (or single madrasah)
  const handleRecenterSchool = () => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const validSchools = visibleSchools.filter((s) => isValidCoord(s.latitude, s.longitude));
    if (validSchools.length > 1) {
      const bounds = L.latLngBounds(validSchools.map((s) => [Number(s.latitude), Number(s.longitude)]));
      map.fitBounds(bounds.pad(0.22), { animate: true, duration: 0.9, maxZoom: 14 });
      return;
    }

    const target = validSchools[0] || safeSchool;
    const lat = Number(target.latitude) || -6.2655;
    const lon = Number(target.longitude) || 106.7844;
    map.flyTo([lat, lon], 14, { duration: 1 });
    const marker = schoolMarkersMapRef.current.get(target.school_id);
    if (marker) marker.openPopup();
  };

  // Fit all visible madrasah + applicants
  const handleFitAllApplicants = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const bounds = L.latLngBounds([]);
    let hasAny = false;

    visibleSchools.forEach((s) => {
      if (isValidCoord(s.latitude, s.longitude)) {
        bounds.extend([Number(s.latitude), Number(s.longitude)]);
        hasAny = true;
      }
    });
    filteredApplicants.forEach((app) => {
      if (isValidCoord(app.latitude, app.longitude)) {
        bounds.extend([Number(app.latitude), Number(app.longitude)]);
        hasAny = true;
      }
    });

    if (hasAny) {
      map.fitBounds(bounds.pad(0.2), { animate: true, duration: 1 });
    }
  };

  // Fly to specific applicant
  const handleFocusApplicant = (app: Application) => {
    if (!mapInstanceRef.current || !app.latitude || !app.longitude) return;
    setActiveApplicant(app);
    mapInstanceRef.current.flyTo([app.latitude, app.longitude], 16, { duration: 1 });
  };

  return (
    <div className="space-y-4" id="sipma-applicant-distribution-map-view">
      {/* Top Metric Cards: Kotak Kecil Rapi Responsif Menyesuaikan Layar */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 sm:gap-2 w-full">
        <div className="bg-white dark:bg-[#111c2d] p-2 rounded-xl border border-slate-200/90 shadow-2xs text-center flex flex-col justify-center min-w-[70px]">
          <div className="text-[9px] sm:text-[10px] text-slate-500 dark:text-white font-bold uppercase tracking-wider truncate">Pendaftar</div>
          <div className="text-sm sm:text-base md:text-lg font-black text-slate-900 dark:text-white leading-tight my-0.5 truncate">{stats.mapped}</div>
          <div className="text-[8px] sm:text-[9px] text-slate-400 dark:text-white font-medium truncate">dari {stats.total}</div>
        </div>

        <div className="bg-gradient-to-br from-emerald-50/80 to-white dark:from-[#0f2422] dark:to-[#111c2d] p-2 rounded-xl border border-emerald-200/80 dark:border-emerald-500/30 shadow-2xs text-center flex flex-col justify-center min-w-[70px]">
          <div className="text-[9px] sm:text-[10px] text-emerald-800 dark:text-emerald-300 font-bold uppercase tracking-wider truncate">Dalam Radius</div>
          <div className="text-sm sm:text-base md:text-lg font-black text-emerald-950 dark:text-emerald-200 leading-tight my-0.5 truncate">{stats.insideZoning}</div>
          <div className="text-[8px] sm:text-[9px] text-emerald-700 dark:text-emerald-400 font-medium truncate">≤ {zoningRadiusKm} km</div>
        </div>

        <div className="bg-gradient-to-br from-rose-50/80 to-white dark:from-[#24141d] dark:to-[#111c2d] p-2 rounded-xl border border-rose-200/80 dark:border-rose-500/30 shadow-2xs text-center flex flex-col justify-center min-w-[70px]">
          <div className="text-[9px] sm:text-[10px] text-rose-800 dark:text-rose-300 font-bold uppercase tracking-wider truncate">Luar Radius</div>
          <div className="text-sm sm:text-base md:text-lg font-black text-rose-950 dark:text-rose-200 leading-tight my-0.5 truncate">{stats.outsideZoning}</div>
          <div className="text-[8px] sm:text-[9px] text-rose-700 dark:text-rose-400 font-medium truncate">&gt; {zoningRadiusKm} km</div>
        </div>

        <div className="bg-white dark:bg-[#111c2d] p-2 rounded-xl border border-slate-200/90 dark:border-slate-800/80 shadow-2xs text-center flex flex-col justify-center min-w-[70px]">
          <div className="text-[9px] sm:text-[10px] text-teal-800 dark:text-teal-300 font-bold uppercase tracking-wider truncate">Jarak Dekat</div>
          <div className="text-sm sm:text-base md:text-lg font-black text-teal-700 dark:text-teal-400 leading-tight my-0.5 truncate">{formatDistanceIndonesian(stats.nearestKm)}</div>
          <div className="text-[8px] sm:text-[9px] text-slate-400 dark:text-white font-medium truncate">Minimum</div>
        </div>

        <div className="bg-white dark:bg-[#111c2d] p-2 rounded-xl border border-slate-200/90 dark:border-slate-800/80 shadow-2xs text-center flex flex-col justify-center min-w-[70px]">
          <div className="text-[9px] sm:text-[10px] text-amber-800 dark:text-amber-300 font-bold uppercase tracking-wider truncate">Jarak Jauh</div>
          <div className="text-sm sm:text-base md:text-lg font-black text-amber-700 dark:text-amber-400 leading-tight my-0.5 truncate">{formatDistanceIndonesian(stats.furthestKm)}</div>
          <div className="text-[8px] sm:text-[9px] text-slate-400 dark:text-white font-medium truncate">Maksimum</div>
        </div>

        <div className="bg-white dark:bg-[#111c2d] p-2 rounded-xl border border-slate-200/90 dark:border-slate-800/80 shadow-2xs text-center flex flex-col justify-center min-w-[70px]">
          <div className="text-[9px] sm:text-[10px] text-indigo-800 dark:text-indigo-300 font-bold uppercase tracking-wider truncate">Rata-Rata</div>
          <div className="text-sm sm:text-base md:text-lg font-black text-indigo-700 dark:text-indigo-400 leading-tight my-0.5 truncate">{formatDistanceIndonesian(stats.avgDistanceKm)}</div>
          <div className="text-[8px] sm:text-[9px] text-slate-400 dark:text-white font-medium truncate">Rerata Siswa</div>
        </div>
      </div>

      {/* Control Toolbar: Ringkas Cukup 1 Kotak Filter dengan Banyak Pilihan Kategori */}
      <div className="bg-white dark:bg-[#111c2d] p-2.5 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-800/80 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 max-w-full overflow-hidden">
        {/* Search input */}
        <div className="relative flex-1 sm:max-w-xs min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-white absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama / no. pendaftar di peta..."
            className="w-full pl-8 pr-3 h-8.5 bg-slate-50 dark:bg-[#0e1726] border border-slate-200 dark:border-slate-800/80 rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/70 focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
          />
        </div>

        {/* 1 Kotak Ringkas Filter Peta dengan Banyak Pilihan Kategori & Aksi Peta: Geser Horizontal di HP */}
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full w-full sm:w-auto pb-1 sm:pb-0 touch-pan-x flex-nowrap min-w-0">
          {/* Cukup 1 Kotak dengan Banyak Pilihan Kategori */}
          <div className="relative min-w-[210px] sm:w-72 shrink-0">
            <Filter className="w-3.5 h-3.5 text-emerald-600 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
            <select
              value={activeCategoryFilter}
              onChange={(e) => handleCategorySelect(e.target.value)}
              aria-label="Pilihan kategori filter peta"
              className="w-full h-8.5 pl-8 pr-7 bg-slate-50 dark:bg-[#0e1726] hover:bg-white border border-slate-200 dark:border-slate-800/80 rounded-lg text-xs font-bold text-slate-800 dark:text-white shadow-2xs focus:bg-white dark:focus:bg-[#0e1726] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all cursor-pointer truncate"
            >
              <option value="all">📍 Semua Kategori (Tampilkan Lengkap)</option>

              {isRegionalMode && allManagedSchools.length > 1 && (
                <optgroup label="── Filter Satuan Madrasah ──">
                  {allManagedSchools.map((sch) => (
                    <option key={sch.school_id} value={`school:${sch.school_id}`}>
                      🏛️ {sch.school_name}
                    </option>
                  ))}
                </optgroup>
              )}

              <optgroup label="── 1. Kategori Jalur Pendaftaran ──">
                <option value="pathway:zonasi">🟢 Jalur Zonasi ({pathwayCounts.zonasi})</option>
                <option value="pathway:afirmasi">🟣 Jalur Afirmasi ({pathwayCounts.afirmasi})</option>
                <option value="pathway:prestasi">🟡 Jalur Prestasi ({pathwayCounts.prestasi})</option>
                <option value="pathway:mutasi">🔵 Jalur Mutasi ({pathwayCounts.mutasi})</option>
              </optgroup>

              <optgroup label="── 2. Kategori Jangkauan Radius ──">
                <option value="zoning:inside">✓ Dalam Radius Zonasi (≤ {zoningRadiusKm} km)</option>
                <option value="zoning:outside">✕ Luar Radius Zonasi (&gt; {zoningRadiusKm} km)</option>
              </optgroup>

              <optgroup label="── 3. Kategori Status Verifikasi ──">
                <option value="verification:terverifikasi">✓ Berkas Terverifikasi ({verifiedCount})</option>
                <option value="verification:menunggu">⏳ Menunggu Verifikasi ({unverifiedCount})</option>
              </optgroup>

              <optgroup label="── 4. Kategori Tampilan Peta ──">
                <option value="layer:streets">🗺️ Peta Jalan (Streets)</option>
                <option value="layer:satellite">🛰️ Citra Satelit</option>
                <option value="layer:terrain">🏔️ Peta Topografi</option>
              </optgroup>

              <optgroup label="── 5. Kategori Lingkar Radius ──">
                <option value="radius:active">⭕ Tampilkan Lingkar Radius ({zoningRadiusKm} km)</option>
                <option value="radius:inactive">🚫 Sembunyikan Lingkar Radius</option>
              </optgroup>
            </select>
          </div>

          {/* Reset Filter Button if any filter active */}
          {(activeCategoryFilter !== 'all' || searchQuery) && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-8.5 px-2.5 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 text-rose-700 dark:text-rose-400 border border-rose-300 rounded-lg text-xs font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              title="Reset seluruh filter ke pengaturan awal"
            >
              Reset
            </button>
          )}

          {/* Quick Recenter Actions */}
          <button
            type="button"
            onClick={handleRecenterSchool}
            className="inline-flex items-center gap-1.5 h-8.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer shrink-0 whitespace-nowrap active:scale-95"
            title="Kembalikan fokus ke titik koordinat madrasah"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>{isRegionalMode && visibleSchools.length > 1 ? `Semua Madrasah (${visibleSchools.length})` : 'Pusat Madrasah'}</span>
          </button>

          <button
            type="button"
            onClick={handleFitAllApplicants}
            className="inline-flex items-center gap-1.5 h-8.5 px-3 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap active:scale-95"
            title="Sesuaikan zoom layar mencakup seluruh pendaftar"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Semua Titik</span>
          </button>
        </div>
      </div>

      {/* Main Map Visual Container with Interactive List Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Map Stage (3 Columns on desktop) */}
        <div className={`${isSidebarOpen ? 'lg:col-span-3' : 'lg:col-span-4'} relative transition-all duration-200`}>
          <div className="rounded-2xl overflow-hidden border border-slate-300 dark:border-slate-700 shadow-md relative bg-slate-100 dark:bg-slate-800/80">
            {/* The Leaflet Canvas */}
            <div ref={mapContainerRef} className="w-full h-[520px] sm:h-[620px] z-0" />

            {/* Bottom-left interactive Legend Floating Badge */}
            <div className="absolute bottom-4 left-4 z-[1000] bg-white/95 dark:bg-[#111c2d]/95 backdrop-blur-md p-3 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xl max-w-xs text-xs space-y-2">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-1.5">
                <span className="font-extrabold text-slate-900 dark:text-white text-xs">Legenda & Indikator</span>
                <span className="text-[10px] bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 px-1.5 py-0.5 rounded font-bold">
                  Radius {zoningRadiusKm} km
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-emerald-600 border border-white flex items-center justify-center text-white text-[9px] font-bold">Z</span>
                  <span>Zonasi (Z)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-purple-600 border border-white flex items-center justify-center text-white text-[9px] font-bold">A</span>
                  <span>Afirmasi (A)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-amber-600 border border-white flex items-center justify-center text-white text-[9px] font-bold">P</span>
                  <span>Prestasi (P)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-blue-600 border border-white flex items-center justify-center text-white text-[9px] font-bold">M</span>
                  <span>Mutasi (M)</span>
                </div>
              </div>

              <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-[11px]">
                <span className="w-4 h-4 rounded-full border-2 border-rose-500 bg-rose-100 flex items-center justify-center text-rose-700 dark:text-rose-400 text-[10px] font-black">!</span>
                <span className="text-slate-700 dark:text-white">Titik Berada di Luar Radius Zonasi</span>
              </div>

              <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-white pt-0.5">
                <span className="w-4 h-4 rounded bg-[#06382b] border border-[#eab849] flex items-center justify-center text-[10px]">🏛️</span>
                <span>
                  {isRegionalMode
                    ? `Titik Madrasah (${visibleSchools.filter((s) => isValidCoord(s.latitude, s.longitude)).length}/${allManagedSchools.length})`
                    : 'Titik Geografis Madrasah'}
                </span>
              </div>
            </div>

            {/* Toggle Sidebar Button */}
            <button
              type="button"
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="absolute top-4 right-4 z-[1000] bg-white/95 dark:bg-[#111c2d]/95 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800/80 shadow-md text-xs font-bold text-slate-700 dark:text-white hover:bg-white flex items-center gap-1.5 cursor-pointer"
              title="Sembunyikan/Tampilkan Daftar Siswa di Samping Peta"
            >
              <Users className="w-3.5 h-3.5 text-emerald-600" />
              <span>{isSidebarOpen ? 'Sembunyikan Panel Murid' : `Tampilkan Murid (${filteredApplicants.length})`}</span>
            </button>
          </div>
        </div>

        {/* Sidebar: Interactive Applicant List (1 Column on desktop) */}
        {isSidebarOpen && (
          <div className="lg:col-span-1 bg-white dark:bg-[#111c2d] rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-sm flex flex-col h-[520px] sm:h-[620px] overflow-hidden">
            <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-[#0e1726]/80">
              <div>
                <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                  Daftar Titik ({filteredApplicants.length})
                </h4>
                <p className="text-[10px] text-slate-500 dark:text-white">Klik calon murid untuk fokus di peta</p>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
                Live Pin
              </span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-1.5">
              {filteredApplicants.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 dark:text-white space-y-1">
                  <MapPin className="w-6 h-6 mx-auto text-slate-300 mb-2" />
                  <div>Tidak ada titik pendaftar yang cocok dengan filter aktif.</div>
                </div>
              ) : (
                filteredApplicants.map((app) => {
                  const student = students[app.registration_number];
                  const targetSchool = getSchoolForApp(app);
                  const appDist = getApplicantDistanceKm(app);
                  const isInside = isAppInsideZoning(app);
                  const isSelected = activeApplicant?.registration_number === app.registration_number;

                  return (
                    <div
                      key={app.registration_number}
                      onClick={() => handleFocusApplicant(app)}
                      className={`p-2.5 rounded-xl transition-all cursor-pointer text-left space-y-1 ${
                        isSelected
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/40 ring-1 ring-emerald-500/20 shadow-xs'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate max-w-[140px]">
                          {student?.name || app.registration_number}
                        </span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            isInside ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          {isInside ? 'Dalam Zonasi' : 'Luar Radius'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-white">
                        <span className="font-mono text-[10px]">{app.registration_number}</span>
                        <span className="font-bold text-slate-800 dark:text-white">
                          {formatDistanceIndonesian(appDist)}
                        </span>
                      </div>

                      {isRegionalMode && (
                        <div className="text-[10px] text-emerald-800 dark:text-emerald-300 font-medium truncate">
                          {targetSchool.school_name}
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[10px] pt-1">
                        <span className="capitalize font-semibold text-slate-600 dark:text-white">Jalur: {app.pathway}</span>
                        {onSelectApplicant && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectApplicant(app.registration_number);
                            }}
                            className="text-emerald-700 dark:text-emerald-400 hover:underline font-bold inline-flex items-center gap-0.5"
                          >
                            <span>Detail</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Sidebar Footer Stats */}
            <div className="p-3 bg-slate-50 dark:bg-[#0e1726] border-t border-slate-100 dark:border-slate-800 text-center text-[11px] text-slate-500 dark:text-white font-medium">
              Radius Zonasi Aktif: <strong className="text-emerald-700 dark:text-emerald-400">{zoningRadiusKm} km</strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
