import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { Globe, GripVertical, Pause, Play, RotateCcw, RotateCw, X } from 'lucide-react';
import type {
  BasemapMode,
  KecamatanCollection,
  KecamatanFeature,
  MetricKey,
  ProximityInspection,
  RthCollection,
  RthPointCollection,
  TemporalMode,
} from '../types/gis';
import {
  generateIdwRasterDataUrl,
  getChoroplethExpression,
  getMetricLabel,
  getNo2,
  getPm25,
  inspectCoordinate,
  type GlobalTrendBounds,
} from '../utils/spatial';

interface MapViewportProps {
  kecData: KecamatanCollection;
  rthData: RthCollection;
  rthPoints: RthPointCollection;
  bbox: [number, number, number, number];
  metric: MetricKey;
  is3D: boolean;
  splitMode: boolean;
  temporalMode: TemporalMode;
  basemap: BasemapMode;
  showChoropleth: boolean;
  showIdwRaster: boolean;
  idwOpacity: number;
  showRthLayer: boolean;
  showLabels: boolean;
  inspectToolActive: boolean;
  selectedKec: KecamatanFeature | null;
  onSelectKec: (kec: KecamatanFeature | null) => void;
  resetSignal: number;
  leftOpen: boolean;
  rightOpen: boolean;
  globalBounds: GlobalTrendBounds;
  isMobile: boolean;
}

const DEFAULT_CENTER: [number, number] = [106.678, -6.242];
const DEFAULT_ZOOM = 10.55;
const MOBILE_CENTER: [number, number] = [106.665, -6.228];
const MOBILE_ZOOM = 10.3;

function getBasemapTiles(mode: BasemapMode): string[] {
  if (mode === 'satellite') {
    return [
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    ];
  }
  if (mode === 'dark') {
    return [
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    ];
  }
  return [
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  ];
}

function buildBaseStyle(mode: BasemapMode): maplibregl.StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    sources: {
      basemap: {
        type: 'raster',
        tiles: getBasemapTiles(mode),
        tileSize: 256,
        attribution: '© Esri · © OpenStreetMap · Open-Meteo CAMS',
      },
    },
    layers: [
      {
        id: 'basemap-layer',
        type: 'raster',
        source: 'basemap',
      },
    ],
  };
}

function getExtrusionHeightExpr(
  metric: MetricKey,
  mode: TemporalMode,
  fc: KecamatanCollection,
  globalBounds?: GlobalTrendBounds
): maplibregl.ExpressionSpecification {
  if (metric === 'rth_ratio') {
    return ['*', ['get', 'rth_ratio_pct'], 140];
  }
  if (metric === 'pm25') {
    const vals = fc.features.map((f) => getPm25(f.properties, mode));
    const mn = mode === 'timelapse' && globalBounds ? globalBounds.pm25Min : Math.min(...vals);
    const mx = mode === 'timelapse' && globalBounds ? globalBounds.pm25Max : Math.max(...vals);
    return ['interpolate', ['linear'], ['get', 'pm25_active'], mn, 220, mx, 3800];
  }
  if (metric === 'no2') {
    const vals = fc.features.map((f) => getNo2(f.properties, mode));
    const mn = mode === 'timelapse' && globalBounds ? globalBounds.no2Min : Math.min(...vals);
    const mx = mode === 'timelapse' && globalBounds ? globalBounds.no2Max : Math.max(...vals);
    return ['interpolate', ['linear'], ['get', 'no2_active'], mn, 220, mx, 3800];
  }
  return ['interpolate', ['linear'], ['get', 'priority_score'], 0, 180, 100, 3600];
}

export const MapViewport: React.FC<MapViewportProps> = ({
  kecData,
  rthData,
  rthPoints,
  bbox,
  metric,
  is3D,
  splitMode,
  temporalMode,
  basemap,
  showChoropleth,
  showIdwRaster,
  idwOpacity,
  showRthLayer,
  showLabels,
  inspectToolActive,
  selectedKec,
  onSelectKec,
  resetSignal,
  leftOpen,
  rightOpen,
  globalBounds,
  isMobile,
}) => {
  const leftContainerRef = useRef<HTMLDivElement | null>(null);
  const rightContainerRef = useRef<HTMLDivElement | null>(null);
  const rightWrapperRef = useRef<HTMLDivElement | null>(null);
  const splitHandleRef = useRef<HTMLDivElement | null>(null);
  const mapLeftRef = useRef<maplibregl.Map | null>(null);
  const mapRightRef = useRef<maplibregl.Map | null>(null);
  const [mapsReady, setMapsReady] = useState({ left: false, right: false });
  const [splitPct, setSplitPct] = useState(50);
  const splitPctRef = useRef(50);
  const draggingSplitRef = useRef(false);
  const splitRafRef = useRef<number | null>(null);
  const [isGlobe, setIsGlobe] = useState(false);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [pitchDeg, setPitchDeg] = useState(55);
  const orbitFrameRef = useRef<number | null>(null);

  const [hoveredInfo, setHoveredInfo] = useState<{
    name: string;
    city: string;
    pm25: number;
    no2: number;
    rth: number;
    score: number;
    x: number;
    y: number;
  } | null>(null);

  const [inspection, setInspection] = useState<ProximityInspection | null>(null);

  const inspectToolRef = useRef(inspectToolActive);
  inspectToolRef.current = inspectToolActive;

  useEffect(() => {
    const cursor = inspectToolActive ? 'crosshair' : '';
    if (mapLeftRef.current) mapLeftRef.current.getCanvas().style.cursor = cursor;
    if (mapRightRef.current) mapRightRef.current.getCanvas().style.cursor = cursor;
  }, [inspectToolActive, mapsReady]);
  const kecDataRef = useRef(kecData);
  kecDataRef.current = kecData;
  const temporalModeRef = useRef(temporalMode);
  temporalModeRef.current = temporalMode;
  const onSelectKecRef = useRef(onSelectKec);
  onSelectKecRef.current = onSelectKec;

  const labelGeoJson = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: 'FeatureCollection',
      features: kecData.features.map((f) => ({
        type: 'Feature',
        properties: {
          id: f.properties.id,
          name: f.properties.name,
          score: f.properties.priority_score,
        },
        geometry: {
          type: 'Point',
          coordinates: [f.properties.center_lon, f.properties.center_lat],
        },
      })),
    }),
    [kecData]
  );

  const idwMetric: 'pm25' | 'no2' | 'priority' =
    metric === 'no2' ? 'no2' : metric === 'priority' ? 'priority' : 'pm25';

  const idwDataUrl = useMemo(() => {
    if (!kecData.features.length) return '';
    return generateIdwRasterDataUrl(
      kecData,
      bbox,
      idwMetric,
      temporalMode,
      2.2,
      200,
      200,
      globalBounds
    );
  }, [kecData, bbox, idwMetric, temporalMode, globalBounds]);

  const imageCoords: [[number, number], [number, number], [number, number], [number, number]] =
    useMemo(
      () => [
        [bbox[0], bbox[3]],
        [bbox[2], bbox[3]],
        [bbox[2], bbox[1]],
        [bbox[0], bbox[1]],
      ],
      [bbox]
    );

  const setupGisLayers = (map: maplibregl.Map, role: 'main' | 'right') => {
    if (!map.getSource('kecamatan')) {
      map.addSource('kecamatan', { type: 'geojson', data: kecDataRef.current });
    }
    if (!map.getSource('kecamatan-labels')) {
      map.addSource('kecamatan-labels', { type: 'geojson', data: labelGeoJson });
    }
    if (!map.getSource('rth-polygons')) {
      map.addSource('rth-polygons', { type: 'geojson', data: rthData });
    }
    if (idwDataUrl && !map.getSource('idw-raster')) {
      map.addSource('idw-raster', {
        type: 'image',
        url: idwDataUrl,
        coordinates: imageCoords,
      });
    }
    if (!map.getSource('proximity-overlay')) {
      map.addSource('proximity-overlay', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    if (!map.getLayer('kec-fill')) {
      map.addLayer({
        id: 'kec-fill',
        type: 'fill',
        source: 'kecamatan',
        paint: {
          'fill-color':
            role === 'right'
              ? getChoroplethExpression(
                  'rth_ratio',
                  temporalModeRef.current,
                  kecDataRef.current,
                  globalBounds
                )
              : getChoroplethExpression(
                  metric,
                  temporalModeRef.current,
                  kecDataRef.current,
                  globalBounds
                ),
          'fill-color-transition': { duration: 420 },
          'fill-opacity': 0.5,
        },
      });
    }

    if (!map.getLayer('kec-3d')) {
      map.addLayer({
        id: 'kec-3d',
        type: 'fill-extrusion',
        source: 'kecamatan',
        layout: { visibility: 'none' },
        paint: {
          'fill-extrusion-color': getChoroplethExpression(
            metric,
            temporalModeRef.current,
            kecDataRef.current,
            globalBounds
          ),
          'fill-extrusion-color-transition': { duration: 420 },
          'fill-extrusion-height': getExtrusionHeightExpr(
            metric,
            temporalModeRef.current,
            kecDataRef.current,
            globalBounds
          ),
          'fill-extrusion-height-transition': { duration: 420 },
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.84,
        },
      });
    }

    if (map.getSource('idw-raster') && !map.getLayer('idw-raster-layer')) {
      map.addLayer({
        id: 'idw-raster-layer',
        type: 'raster',
        source: 'idw-raster',
        layout: { visibility: role === 'right' ? 'none' : 'visible' },
        paint: { 'raster-opacity': idwOpacity, 'raster-fade-duration': 0 },
      });
    }

    if (!map.getLayer('rth-fill')) {
      map.addLayer({
        id: 'rth-fill',
        type: 'fill',
        source: 'rth-polygons',
        paint: {
          'fill-color': '#059669',
          'fill-opacity': role === 'right' ? 0.85 : 0.72,
        },
      });
      map.addLayer({
        id: 'rth-outline',
        type: 'line',
        source: 'rth-polygons',
        paint: {
          'line-color': '#047857',
          'line-width': 0.7,
          'line-opacity': 0.8,
        },
      });
    }

    if (!map.getLayer('kec-outline')) {
      map.addLayer({
        id: 'kec-outline',
        type: 'line',
        source: 'kecamatan',
        paint: {
          'line-color': '#27272a',
          'line-width': 1.1,
          'line-opacity': 0.65,
        },
      });
    }

    if (!map.getLayer('kec-selected')) {
      map.addLayer({
        id: 'kec-selected',
        type: 'line',
        source: 'kecamatan',
        filter: ['==', ['get', 'id'], ''],
        paint: {
          'line-color': '#09090b',
          'line-width': 2.8,
        },
      });
    }

    if (!map.getLayer('proximity-line')) {
      map.addLayer({
        id: 'proximity-line',
        type: 'line',
        source: 'proximity-overlay',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: {
          'line-color': '#09090b',
          'line-width': 2,
          'line-dasharray': [2, 2],
        },
      });
      map.addLayer({
        id: 'proximity-points',
        type: 'circle',
        source: 'proximity-overlay',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 5.5,
          'circle-color': ['match', ['get', 'kind'], 'rth', '#059669', '#09090b'],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
        },
      });
    }

    if (!map.getLayer('kec-labels')) {
      map.addLayer({
        id: 'kec-labels',
        type: 'symbol',
        source: 'kecamatan-labels',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 10.5,
          'text-anchor': 'center',
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#18181b',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.6,
        },
      });
    }
  };

  const attachInteractions = (map: maplibregl.Map) => {
    const handleHover = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      map.getCanvas().style.cursor = inspectToolRef.current ? 'crosshair' : 'pointer';
      const id = f.properties?.id;
      const full = kecDataRef.current.features.find((k) => k.properties.id === id);
      if (full) {
        const p = full.properties;
        setHoveredInfo({
          name: p.name,
          city: p.city,
          pm25: getPm25(p, temporalModeRef.current),
          no2: getNo2(p, temporalModeRef.current),
          rth: p.rth_ratio_pct,
          score: p.priority_score,
          x: e.point.x,
          y: e.point.y,
        });
      }
    };

    const handleLeave = () => {
      map.getCanvas().style.cursor = inspectToolRef.current ? 'crosshair' : '';
      setHoveredInfo(null);
    };

    map.on('mousemove', 'kec-fill', handleHover);
    map.on('mousemove', 'kec-3d', handleHover);
    map.on('mouseleave', 'kec-fill', handleLeave);
    map.on('mouseleave', 'kec-3d', handleLeave);

    map.on('click', (e) => {
      const coord: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      if (inspectToolRef.current) {
        const res = inspectCoordinate(coord, kecDataRef.current, rthPoints, temporalModeRef.current);
        setInspection(res);
        return;
      }

      const layers = ['kec-fill', 'kec-3d'].filter((l) => {
        if (!map.getLayer(l)) return false;
        return map.getLayoutProperty(l, 'visibility') !== 'none';
      });
      const features = layers.length > 0 ? map.queryRenderedFeatures(e.point, { layers }) : [];
      if (features.length > 0) {
        const id = features[0].properties?.id;
        const full = kecDataRef.current.features.find((k) => k.properties.id === id);
        if (full) onSelectKecRef.current(full);
      } else {
        onSelectKecRef.current(null);
      }
    });
  };

  useEffect(() => {
    if (!leftContainerRef.current) return;
    const mobileInit = window.innerWidth < 768;
    const map = new maplibregl.Map({
      container: leftContainerRef.current,
      style: buildBaseStyle(basemap),
      center: mobileInit ? MOBILE_CENTER : DEFAULT_CENTER,
      zoom: mobileInit ? MOBILE_ZOOM : DEFAULT_ZOOM,
      pitch: 0,
      bearing: 0,
      maxPitch: 80,
      dragRotate: true,
      pitchWithRotate: true,
      touchPitch: true,
    });

    map.on('pitch', () => {
      setPitchDeg(Math.round(map.getPitch()));
    });

    // Stop auto-orbit gracefully if user manually grabs the map
    map.on('mousedown', () => setAutoOrbit(false));
    map.on('touchstart', () => setAutoOrbit(false));

    if (!mobileInit) {
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-left');
      map.addControl(new maplibregl.ScaleControl({ maxWidth: 100, unit: 'metric' }), 'bottom-left');
    }

    map.on('load', () => {
      setupGisLayers(map, 'main');
      setMapsReady((prev) => ({ ...prev, left: true }));
    });

    attachInteractions(map);

    mapLeftRef.current = map;

    return () => {
      map.remove();
      mapLeftRef.current = null;
      setMapsReady((prev) => ({ ...prev, left: false }));
    };
  }, []);

  useEffect(() => {
    if (!splitMode) {
      if (mapRightRef.current) {
        mapRightRef.current.remove();
        mapRightRef.current = null;
        setMapsReady((prev) => ({ ...prev, right: false }));
      }
      return;
    }
    if (!rightContainerRef.current || !mapLeftRef.current) return;

    const mainMap = mapLeftRef.current;
    // Immediately flatten and exit Globe/Orbit before mounting Split rightMap
    setAutoOrbit(false);
    setIsGlobe(false);
    mainMap.stop();
    try {
      mainMap.setProjection({ type: 'mercator' });
    } catch {
      // ignore if style still initializing
    }
    mainMap.jumpTo({ pitch: 0, bearing: 0 });
    mainMap.dragRotate.disable();
    mainMap.touchPitch.disable();

    const rightMap = new maplibregl.Map({
      container: rightContainerRef.current,
      style: buildBaseStyle(basemap),
      center: mainMap.getCenter(),
      zoom: mainMap.getZoom(),
      pitch: 0,
      bearing: 0,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });

    rightMap.on('load', () => {
      setupGisLayers(rightMap, 'right');
      setMapsReady((prev) => ({ ...prev, right: true }));
    });

    attachInteractions(rightMap);

    let syncing = false;
    const syncToRight = () => {
      if (syncing) return;
      syncing = true;
      rightMap.jumpTo({
        center: mainMap.getCenter(),
        zoom: mainMap.getZoom(),
        bearing: 0,
        pitch: 0,
      });
      syncing = false;
    };
    const syncToLeft = () => {
      if (syncing) return;
      syncing = true;
      mainMap.jumpTo({
        center: rightMap.getCenter(),
        zoom: rightMap.getZoom(),
        bearing: 0,
        pitch: 0,
      });
      syncing = false;
    };

    mainMap.on('move', syncToRight);
    rightMap.on('move', syncToLeft);
    mapRightRef.current = rightMap;

    return () => {
      mainMap.off('move', syncToRight);
      rightMap.off('move', syncToLeft);
      mainMap.dragRotate.enable();
      mainMap.touchPitch.enable();
      rightMap.remove();
      mapRightRef.current = null;
      setMapsReady((prev) => ({ ...prev, right: false }));
    };
  }, [splitMode]);

  // Update basemap tiles + adapt label/outline contrast for light vs dark/satellite
  useEffect(() => {
    const isLight = basemap === 'light';
    const updateBasemap = (map: maplibregl.Map | null) => {
      if (!map || !map.getSource('basemap')) return;
      const src = map.getSource('basemap') as maplibregl.RasterTileSource | undefined;
      if (src && typeof src.setTiles === 'function') {
        src.setTiles(getBasemapTiles(basemap));
      }
      if (map.getLayer('kec-outline')) {
        map.setPaintProperty('kec-outline', 'line-color', isLight ? '#27272a' : '#e4e4e7');
      }
      if (map.getLayer('kec-selected')) {
        map.setPaintProperty('kec-selected', 'line-color', isLight ? '#09090b' : '#ffffff');
      }
      if (map.getLayer('kec-labels')) {
        map.setPaintProperty('kec-labels', 'text-color', isLight ? '#18181b' : '#fafafa');
        map.setPaintProperty('kec-labels', 'text-halo-color', isLight ? '#ffffff' : '#09090b');
      }
      if (map.getLayer('proximity-line')) {
        map.setPaintProperty('proximity-line', 'line-color', isLight ? '#09090b' : '#ffffff');
      }
    };
    updateBasemap(mapLeftRef.current);
    updateBasemap(mapRightRef.current);
  }, [basemap, mapsReady]);

  useEffect(() => {
    const applyToMap = (map: maplibregl.Map | null, role: 'main' | 'right') => {
      // Check layer/source existence rather than map.isStyleLoaded() so mode switches
      // (3D -> Split, Globe -> Mercator) are never skipped while tiles are fetching
      if (!map || !map.getSource('kecamatan')) return;

      const kecSrc = map.getSource('kecamatan') as maplibregl.GeoJSONSource | undefined;
      if (kecSrc) kecSrc.setData(kecData);

      const idwSrc = map.getSource('idw-raster') as maplibregl.ImageSource | undefined;
      if (idwSrc && idwDataUrl) {
        idwSrc.updateImage({ url: idwDataUrl, coordinates: imageCoords });
      }

      // In Globe projection, drape crisp flat choropleth on the 3D sphere instead of fill-extrusion
      // to avoid MapLibre v5 WebGL extrusion clipping/glitches across GPUs
      const activeIs3D = is3D && !splitMode && !isGlobe;
      const effectiveMetric: MetricKey =
        splitMode && role === 'main'
          ? metric === 'no2'
            ? 'no2'
            : 'pm25'
          : splitMode && role === 'right'
          ? 'rth_ratio'
          : metric;

      const colorExpr = getChoroplethExpression(effectiveMetric, temporalMode, kecData, globalBounds);

      if (map.getLayer('kec-fill')) {
        map.setLayoutProperty(
          'kec-fill',
          'visibility',
          showChoropleth && !activeIs3D ? 'visible' : 'none'
        );
        map.setPaintProperty('kec-fill', 'fill-color', colorExpr);
        map.setPaintProperty(
          'kec-fill',
          'fill-opacity',
          isGlobe ? 0.72 : role === 'main' && (showIdwRaster || splitMode) ? 0.28 : 0.56
        );
      }

      if (map.getLayer('kec-3d')) {
        const show3DHere = role === 'main' && showChoropleth && activeIs3D;
        map.setLayoutProperty('kec-3d', 'visibility', show3DHere ? 'visible' : 'none');
        if (show3DHere) {
          map.setPaintProperty('kec-3d', 'fill-extrusion-color', colorExpr);
          map.setPaintProperty(
            'kec-3d',
            'fill-extrusion-height',
            getExtrusionHeightExpr(effectiveMetric, temporalMode, kecData, globalBounds)
          );
        }
      }

      if (map.getLayer('idw-raster-layer')) {
        const showRasterHere =
          role === 'right'
            ? false
            : splitMode
            ? true
            : showIdwRaster && !activeIs3D && !isGlobe;
        map.setLayoutProperty(
          'idw-raster-layer',
          'visibility',
          showRasterHere ? 'visible' : 'none'
        );
        map.setPaintProperty('idw-raster-layer', 'raster-opacity', idwOpacity);
      }

      if (map.getLayer('rth-fill') && map.getLayer('rth-outline')) {
        const rthVisible =
          splitMode && role === 'main'
            ? false
            : splitMode && role === 'right'
            ? true
            : showRthLayer;
        map.setLayoutProperty('rth-fill', 'visibility', rthVisible ? 'visible' : 'none');
        map.setLayoutProperty('rth-outline', 'visibility', rthVisible ? 'visible' : 'none');
      }

      if (map.getLayer('kec-labels')) {
        map.setLayoutProperty('kec-labels', 'visibility', showLabels ? 'visible' : 'none');
      }

      if (map.getLayer('kec-selected')) {
        map.setFilter('kec-selected', ['==', ['get', 'id'], selectedKec?.properties.id ?? '__none__']);
      }
    };

    applyToMap(mapLeftRef.current, 'main');
    applyToMap(mapRightRef.current, 'right');
  }, [
    kecData,
    idwDataUrl,
    imageCoords,
    metric,
    is3D,
    isGlobe,
    splitMode,
    temporalMode,
    showChoropleth,
    showIdwRaster,
    idwOpacity,
    showRthLayer,
    showLabels,
    selectedKec,
    mapsReady,
  ]);

  useEffect(() => {
    const map = mapLeftRef.current;
    if (!map) return;
    map.stop();
    if (is3D && !splitMode) {
      setPitchDeg(56);
      map.easeTo({
        center: isMobile ? MOBILE_CENTER : DEFAULT_CENTER,
        zoom: isMobile ? MOBILE_ZOOM : DEFAULT_ZOOM,
        pitch: 56,
        bearing: -18,
        duration: 650,
      });
    } else {
      setAutoOrbit(false);
      setIsGlobe(false);
      setPitchDeg(0);
      try {
        map.setProjection({ type: 'mercator' });
      } catch {
        // ignore if style not yet ready
      }
      if (splitMode) {
        map.jumpTo({ pitch: 0, bearing: 0 });
      } else {
        map.easeTo({
          center: isMobile ? MOBILE_CENTER : DEFAULT_CENTER,
          zoom: isMobile ? MOBILE_ZOOM : DEFAULT_ZOOM,
          pitch: 0,
          bearing: 0,
          duration: 500,
        });
      }
    }
  }, [is3D, splitMode]);

  // Native MapLibre v5 3D Globe projection toggle (cleanly separated from camera handler)
  useEffect(() => {
    const map = mapLeftRef.current;
    if (!map || !mapsReady.left) return;
    const useGlobe = is3D && !splitMode && isGlobe;
    try {
      map.setProjection({ type: useGlobe ? 'globe' : 'mercator' });
      map.triggerRepaint();
    } catch {
      // Fallback if style not ready
    }
  }, [isGlobe, is3D, splitMode, mapsReady.left]);

  // Smooth 360-degree camera orbit animation for 3D presentation mode
  useEffect(() => {
    if (!autoOrbit || !is3D || splitMode) {
      if (orbitFrameRef.current !== null) {
        cancelAnimationFrame(orbitFrameRef.current);
        orbitFrameRef.current = null;
      }
      return;
    }

    let lastTs = performance.now();
    const tick = (now: number) => {
      const map = mapLeftRef.current;
      if (!map) return;
      const dt = Math.min((now - lastTs) / 1000, 0.1);
      lastTs = now;
      map.rotateTo((map.getBearing() + dt * 14) % 360, { duration: 0 });
      orbitFrameRef.current = requestAnimationFrame(tick);
    };
    orbitFrameRef.current = requestAnimationFrame(tick);

    return () => {
      if (orbitFrameRef.current !== null) {
        cancelAnimationFrame(orbitFrameRef.current);
        orbitFrameRef.current = null;
      }
    };
  }, [autoOrbit, is3D, splitMode]);

  const rotateBy = (deltaDeg: number) => {
    setAutoOrbit(false);
    const map = mapLeftRef.current;
    if (!map) return;
    map.easeTo({ bearing: map.getBearing() + deltaDeg, duration: 450 });
  };

  const handlePitchSlider = (deg: number) => {
    setPitchDeg(deg);
    const map = mapLeftRef.current;
    if (!map) return;
    map.jumpTo({ pitch: deg });
  };

  const handleToggleGlobe = () => {
    setAutoOrbit(false);
    const next = !isGlobe;
    setIsGlobe(next);
    const map = mapLeftRef.current;
    if (!map) return;
    map.stop();
    try {
      map.setProjection({ type: next ? 'globe' : 'mercator' });
    } catch {
      // ignore if style not ready
    }
    if (next) {
      setPitchDeg(26);
      map.easeTo({
        center: [106.68, -6.24],
        zoom: isMobile ? 3.2 : 4.2,
        pitch: 26,
        bearing: 0,
        duration: 900,
      });
    } else {
      setPitchDeg(56);
      map.easeTo({
        center: isMobile ? MOBILE_CENTER : DEFAULT_CENTER,
        zoom: isMobile ? MOBILE_ZOOM : DEFAULT_ZOOM,
        pitch: 56,
        bearing: -18,
        duration: 850,
      });
    }
  };

  useEffect(() => {
    const map = mapLeftRef.current;
    if (!map || !selectedKec) return;
    map.flyTo({
      center: [selectedKec.properties.center_lon, selectedKec.properties.center_lat],
      zoom: Math.max(map.getZoom(), 12.1),
      duration: 800,
    });
  }, [selectedKec?.properties.id]);

  useEffect(() => {
    if (resetSignal === 0) return;
    const map = mapLeftRef.current;
    if (!map) return;
    map.flyTo({
      center: isMobile ? MOBILE_CENTER : DEFAULT_CENTER,
      zoom: isMobile ? MOBILE_ZOOM : DEFAULT_ZOOM,
      pitch: is3D && !splitMode ? 56 : 0,
      bearing: is3D && !splitMode ? -18 : 0,
      duration: 750,
    });
  }, [resetSignal, isMobile]);

  useEffect(() => {
    const fc: GeoJSON.FeatureCollection = inspection
      ? {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { kind: 'line' },
              geometry: {
                type: 'LineString',
                coordinates: [inspection.clickedCoord, inspection.nearestRthCoord],
              },
            },
            {
              type: 'Feature',
              properties: { kind: 'click' },
              geometry: { type: 'Point', coordinates: inspection.clickedCoord },
            },
            {
              type: 'Feature',
              properties: { kind: 'rth' },
              geometry: { type: 'Point', coordinates: inspection.nearestRthCoord },
            },
          ],
        }
      : { type: 'FeatureCollection', features: [] };

    const updateSrc = (map: maplibregl.Map | null) => {
      if (!map || !map.getSource('proximity-overlay')) return;
      const src = map.getSource('proximity-overlay') as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(fc);
    };
    updateSrc(mapLeftRef.current);
    updateSrc(mapRightRef.current);
  }, [inspection, mapsReady]);

  const applySplitDom = (pct: number) => {
    const clamped = Math.max(8, Math.min(92, pct));
    splitPctRef.current = clamped;
    if (splitRafRef.current !== null) cancelAnimationFrame(splitRafRef.current);
    splitRafRef.current = requestAnimationFrame(() => {
      if (rightWrapperRef.current) {
        rightWrapperRef.current.style.clipPath = `inset(0 0 0 ${clamped}%)`;
      }
      if (splitHandleRef.current) {
        splitHandleRef.current.style.left = `${clamped}%`;
        splitHandleRef.current.setAttribute('aria-valuenow', String(Math.round(clamped)));
      }
      splitRafRef.current = null;
    });
  };

  const updateSplitFromClientX = (clientX: number) => {
    if (!leftContainerRef.current) return;
    const rect = leftContainerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    applySplitDom(((clientX - rect.left) / rect.width) * 100);
  };

  // Native non-passive touch & mouse drag listeners for 60fps zero-rerender mobile Split dragging
  useEffect(() => {
    if (!splitMode) return;
    const handle = splitHandleRef.current;
    if (!handle) return;

    const setMapsDragPan = (enabled: boolean) => {
      if (enabled) {
        mapLeftRef.current?.dragPan.enable();
        mapRightRef.current?.dragPan.enable();
      } else {
        mapLeftRef.current?.dragPan.disable();
        mapRightRef.current?.dragPan.disable();
      }
    };

    const startDrag = (clientX: number) => {
      draggingSplitRef.current = true;
      setMapsDragPan(false);
      updateSplitFromClientX(clientX);
    };

    const endDrag = () => {
      if (!draggingSplitRef.current) return;
      draggingSplitRef.current = false;
      setMapsDragPan(true);
      setSplitPct(splitPctRef.current);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (!e.touches[0]) return;
      e.preventDefault();
      e.stopPropagation();
      startDrag(e.touches[0].clientX);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!draggingSplitRef.current || !e.touches[0]) return;
      e.preventDefault();
      e.stopPropagation();
      updateSplitFromClientX(e.touches[0].clientX);
    };

    const onMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      startDrag(e.clientX);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!draggingSplitRef.current) return;
      e.preventDefault();
      updateSplitFromClientX(e.clientX);
    };

    handle.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', endDrag);
    window.addEventListener('touchcancel', endDrag);

    handle.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', endDrag);

    return () => {
      draggingSplitRef.current = false;
      setMapsDragPan(true);
      if (splitRafRef.current !== null) cancelAnimationFrame(splitRafRef.current);
      handle.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', endDrag);
      window.removeEventListener('touchcancel', endDrag);
      handle.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', endDrag);
    };
  }, [splitMode]);

  const legendStats = useMemo(() => {
    const info = getMetricLabel(metric);
    if (metric === 'rth_ratio') {
      return {
        ...info,
        min: '0%',
        mid: '12%',
        max: '30%+',
        gradient: 'linear-gradient(to right, #7f1d1d, #dc2626, #f59e0b, #84cc16, #22c55e, #059669)',
      };
    }
    if (metric === 'pm25') {
      const vals = kecData.features.map((f) => getPm25(f.properties, temporalMode));
      const mn = temporalMode === 'timelapse' ? globalBounds.pm25Min : Math.min(...vals);
      const mx = temporalMode === 'timelapse' ? globalBounds.pm25Max : Math.max(...vals);
      return {
        ...info,
        min: `${mn.toFixed(1)}`,
        mid: `${((mn + mx) / 2).toFixed(1)}`,
        max: `${mx.toFixed(1)} µg/m³`,
        gradient: 'linear-gradient(to right, #10b981, #84cc16, #eab308, #f97316, #b91c1c)',
      };
    }
    if (metric === 'no2') {
      const vals = kecData.features.map((f) => getNo2(f.properties, temporalMode));
      const mn = temporalMode === 'timelapse' ? globalBounds.no2Min : Math.min(...vals);
      const mx = temporalMode === 'timelapse' ? globalBounds.no2Max : Math.max(...vals);
      return {
        ...info,
        min: `${mn.toFixed(1)}`,
        mid: `${((mn + mx) / 2).toFixed(1)}`,
        max: `${mx.toFixed(1)} µg/m³`,
        gradient: 'linear-gradient(to right, #1d4ed8, #06b6d4, #eab308, #f97316, #b91c1c)',
      };
    }
    return {
      ...info,
      min: '0',
      mid: '50',
      max: '100',
      gradient: 'linear-gradient(to right, #16a34a, #84cc16, #eab308, #f97316, #dc2626, #991b1b)',
    };
  }, [kecData, metric, temporalMode]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-zinc-200">
      {/* Main / Left Map (wrapped so MapLibre's .maplibregl-map position:relative cannot break overlay) */}
      <div className="absolute inset-0 w-full h-full">
        <div ref={leftContainerRef} className="w-full h-full" />
      </div>

      {/* Right Split Map (explicit absolute overlay clipped directly via ref for 60fps mobile drag) */}
      {splitMode && (
        <div
          ref={rightWrapperRef}
          className="absolute inset-0 w-full h-full"
          style={{ clipPath: `inset(0 0 0 ${splitPct}%)`, willChange: 'clip-path' }}
        >
          <div ref={rightContainerRef} className="w-full h-full" />
        </div>
      )}

      {/* Split-Screen Handle & Clean Labels */}
      {splitMode && (
        <>
          {/* Wide 48px touch strip with native non-passive touch listeners & zero React re-renders */}
          <div
            ref={splitHandleRef}
            role="slider"
            tabIndex={0}
            aria-label="Geser pembatas split-screen"
            aria-valuemin={8}
            aria-valuemax={92}
            aria-valuenow={Math.round(splitPct)}
            className="absolute top-0 bottom-0 -translate-x-1/2 z-30 w-12 flex items-center justify-center cursor-ew-resize touch-none select-none"
            style={{ left: `${splitPct}%`, touchAction: 'none', willChange: 'left' }}
          >
            <div className="w-[1.5px] h-full bg-zinc-900 shadow-[0_0_0_1px_rgba(255,255,255,0.65)] pointer-events-none" />
            <div
              className={`absolute top-1/2 -translate-y-1/2 rounded-full bg-white border border-zinc-300 text-zinc-800 shadow-md flex items-center justify-center pointer-events-none ${
                isMobile ? 'w-11 h-11' : 'w-8 h-8'
              }`}
            >
              <GripVertical className={isMobile ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
            </div>
          </div>

          <div
            className={`absolute z-10 bg-white/95 border border-zinc-200 px-2.5 py-1 rounded-md shadow-sm text-[11px] font-medium text-zinc-800 pointer-events-none whitespace-nowrap ${
              isMobile ? 'top-[104px] left-2.5 max-w-[46%] truncate' : 'top-15'
            }`}
            style={isMobile ? undefined : { left: leftOpen ? 276 : 16 }}
          >
            {isMobile
              ? `Kiri: ${metric === 'no2' ? 'NO₂' : 'PM2.5'}`
              : `Kiri: Polusi ${metric === 'no2' ? 'NO₂' : 'PM2.5'} (IDW)`}
          </div>
          <div
            className={`absolute z-10 bg-white/95 border border-zinc-200 px-2.5 py-1 rounded-md shadow-sm text-[11px] font-medium text-zinc-800 pointer-events-none whitespace-nowrap ${
              isMobile ? 'top-[104px] right-2.5 max-w-[46%] truncate' : 'top-15'
            }`}
            style={isMobile ? undefined : { right: rightOpen ? 364 : 16 }}
          >
            {isMobile ? 'Kanan: RTH (%)' : 'Kanan: Sebaran & Rasio RTH (%)'}
          </div>
        </>
      )}

      {/* Crisp Paper-White Hover Tooltip (desktop pointer only) */}
      {hoveredInfo && !inspectToolActive && !isMobile && (
        <div
          className="absolute z-30 pointer-events-none bg-white/96 border border-zinc-200 rounded-lg px-3 py-2 shadow-lg text-xs min-w-[178px]"
          style={{
            left: Math.min(hoveredInfo.x + 14, window.innerWidth - 220),
            top: Math.max(hoveredInfo.y - 12, 64),
          }}
        >
          <div className="text-[10px] text-zinc-500">{hoveredInfo.city}</div>
          <div className="font-semibold text-zinc-950 text-xs mt-0.5">Kec. {hoveredInfo.name}</div>
          <div className="mt-1.5 pt-1.5 border-t border-zinc-100 space-y-0.5 font-mono text-[11px]">
            <div className="flex justify-between gap-4">
              <span className="text-zinc-500 font-sans">Prioritas</span>
              <span className="text-zinc-950 font-medium">{hoveredInfo.score.toFixed(1)}/100</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-zinc-500 font-sans">PM2.5</span>
              <span className="text-zinc-900">{hoveredInfo.pm25.toFixed(1)} µg/m³</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-zinc-500 font-sans">NO₂</span>
              <span className="text-zinc-900">{hoveredInfo.no2.toFixed(1)} µg/m³</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-zinc-500 font-sans">Rasio RTH</span>
              <span className="text-emerald-700 font-medium">{hoveredInfo.rth.toFixed(2)}%</span>
            </div>
          </div>
        </div>
      )}

      {/* Proximity Inspection Floating Sheet */}
      {inspection && (
        <div
          className={`absolute z-30 bg-white/96 border border-zinc-200 rounded-lg p-3.5 shadow-lg text-xs ${
            isMobile
              ? 'top-[104px] left-2.5 right-2.5'
              : 'top-16 left-1/2 -translate-x-1/2 w-[312px]'
          }`}
        >
          <div className="flex items-start justify-between gap-2 pb-2 border-b border-zinc-100">
            <div>
              <div className="text-[11px] font-semibold text-zinc-950">Inspeksi Titik Spasial</div>
              <div className="text-[10px] text-zinc-500">
                {inspection.kecamatanName
                  ? `Kec. ${inspection.kecamatanName}, ${inspection.city}`
                  : 'Di luar batas 20 kecamatan studi'}
              </div>
            </div>
            <button
              onClick={() => setInspection(null)}
              aria-label="Tutup hasil inspeksi"
              className="text-zinc-400 hover:text-zinc-800 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 divide-x divide-zinc-200 my-2.5 font-mono">
            <div className="pr-2.5">
              <div className="text-[10px] font-sans text-zinc-500">IDW PM2.5 Lokal</div>
              <div className="text-sm font-semibold text-zinc-950">
                {inspection.interpolatedPm25} µg/m³
              </div>
            </div>
            <div className="pl-2.5">
              <div className="text-[10px] font-sans text-zinc-500">IDW NO₂ Lokal</div>
              <div className="text-sm font-semibold text-zinc-950">
                {inspection.interpolatedNo2} µg/m³
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-zinc-100">
            <div className="flex items-baseline justify-between text-[10px] text-zinc-500">
              <span>RTH Terdekat (Turf.js)</span>
              <span className="font-mono text-zinc-800 font-medium">
                {inspection.distanceKm} km (~{inspection.walkingMinutes} mnt)
              </span>
            </div>
            <div className="text-xs font-medium text-zinc-950 mt-0.5">
              {inspection.nearestRthName}
            </div>
            <div className="text-[10px] text-zinc-500">
              {inspection.nearestRthCategory} · {inspection.nearestRthAreaHa.toFixed(2)} Ha
            </div>
          </div>
        </div>
      )}

      {/* 3D Interactive Camera Orbit & Globe Bar (visible in 3D mode) */}
      {is3D && !splitMode && (!isMobile || (!leftOpen && !rightOpen)) && (
        <div
          className={`absolute bottom-7 z-20 bg-white/95 backdrop-blur-md border border-zinc-200/90 rounded-lg shadow-[0_2px_12px_rgba(0,0,0,0.08)] px-2.5 py-1.5 flex items-center gap-2 text-xs select-none transition-all ${
            isMobile ? 'left-2.5 right-2.5 justify-between' : ''
          }`}
          style={isMobile ? undefined : { left: leftOpen ? 276 : 56 }}
        >
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => rotateBy(-45)}
              title="Putar kamera ke kiri 45° (atau klik kanan + drag)"
              className="h-7 w-7 rounded-md text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 flex items-center justify-center transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setAutoOrbit((v) => !v)}
              title={
                autoOrbit
                  ? 'Hentikan rotasi otomatis'
                  : 'Putar kamera 360° otomatis (klik kanan / Ctrl + drag untuk putar manual)'
              }
              className={`h-7 px-2 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                autoOrbit
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
              }`}
            >
              {autoOrbit ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              Orbit
            </button>
            <button
              type="button"
              onClick={() => rotateBy(45)}
              title="Putar kamera ke kanan 45° (atau klik kanan + drag)"
              className="h-7 w-7 rounded-md text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 flex items-center justify-center transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <span className="h-4 w-px bg-zinc-200" />

          <div className="flex items-center gap-1.5">
            {!isMobile && <span className="text-[10px] text-zinc-500">Tilt</span>}
            <input
              type="range"
              min={0}
              max={78}
              value={pitchDeg}
              onChange={(e) => handlePitchSlider(Number(e.target.value))}
              className={isMobile ? 'w-14' : 'w-16'}
            />
            <span className="text-[10px] font-mono text-zinc-600 w-6">{pitchDeg}°</span>
          </div>

          <span className="h-4 w-px bg-zinc-200" />

          <button
            type="button"
            onClick={handleToggleGlobe}
            title="Beralih antara peta 3D datar dan proyeksi Bola Bumi 3D (Globe)"
            className={`h-7 px-2 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
              isGlobe
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Globe
          </button>
        </div>
      )}

      {/* Compact Cartographic Legend (auto-adapts for Split Mode & hides cleanly on mobile) */}
      {(!isMobile || (!leftOpen && !rightOpen && !is3D && temporalMode !== 'timelapse')) && (
        <div
          className={`absolute z-10 bg-white/95 backdrop-blur-md border border-zinc-200/90 rounded-lg px-3 py-2 shadow-[0_2px_10px_rgba(0,0,0,0.06)] transition-all ${
            isMobile
              ? 'bottom-7 left-2.5 w-[188px]'
              : temporalMode === 'timelapse'
              ? 'bottom-[120px] xl:bottom-7 w-[214px]'
              : 'bottom-7 w-[214px]'
          }`}
          style={isMobile ? undefined : { right: rightOpen ? 360 : 16 }}
        >
          {splitMode ? (
            <div className="space-y-2">
              <div>
                <div className="text-[10.5px] font-medium text-zinc-800 mb-1">
                  Kiri: {metric === 'no2' ? 'NO₂ (IDW)' : 'PM2.5 (IDW)'}
                </div>
                <div
                  className="h-1.5 w-full rounded-sm"
                  style={{
                    background:
                      metric === 'no2'
                        ? 'linear-gradient(to right, #1d4ed8, #06b6d4, #eab308, #f97316, #b91c1c)'
                        : 'linear-gradient(to right, #10b981, #84cc16, #eab308, #f97316, #b91c1c)',
                  }}
                />
                <div className="flex justify-between text-[9.5px] font-mono text-zinc-500 mt-0.5">
                  <span>Rendah</span>
                  <span>Tinggi (µg/m³)</span>
                </div>
              </div>
              <div className="pt-1.5 border-t border-zinc-100">
                <div className="text-[10.5px] font-medium text-zinc-800 mb-1">Kanan: Rasio RTH (%)</div>
                <div
                  className="h-1.5 w-full rounded-sm"
                  style={{
                    background:
                      'linear-gradient(to right, #7f1d1d, #dc2626, #f59e0b, #84cc16, #22c55e, #059669)',
                  }}
                />
                <div className="flex justify-between text-[9.5px] font-mono text-zinc-500 mt-0.5">
                  <span>0%</span>
                  <span>12%</span>
                  <span>30%+</span>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-[11px] font-medium text-zinc-800 truncate">{legendStats.title}</span>
                {is3D && !splitMode && (
                  <span className="text-[9px] font-mono text-zinc-500 uppercase">
                    {isGlobe ? 'GLOBE' : '3D'}
                  </span>
                )}
              </div>
              <div className="h-2 w-full rounded-sm" style={{ background: legendStats.gradient }} />
              <div className="flex justify-between text-[10px] font-mono text-zinc-500 mt-1">
                <span>{legendStats.min}</span>
                <span>{legendStats.mid}</span>
                <span>{legendStats.max}</span>
              </div>
              {showRthLayer && (
                <div className="mt-1.5 pt-1.5 border-t border-zinc-100 flex items-center gap-2 text-[10px] text-zinc-600">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-600 inline-block shrink-0" />
                  Poligon RTH OSM
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
