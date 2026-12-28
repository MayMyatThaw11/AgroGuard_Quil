import React, { useState } from 'react';
import {
  Globe2,
  MapPin,
  UploadCloud,
  CheckCircle2,
  Layers,
  Ruler,
  Compass,
  X,
  ArrowRight,
  FolderUp,
  AlertTriangle
} from 'lucide-react';
import { REAL_WORLD_EARTH_PARCELS, buildCustomGoogleEarthParcel } from '../lib/googleEarth';
import { OnboardFarmDialog } from './onboard/OnboardFarmDialog.tsx';
import type { GoogleEarthLandParcel } from '../types';

interface GoogleEarthImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectParcel: (parcel: GoogleEarthLandParcel) => void;
  currentParcelId?: string;
}

export const GoogleEarthImportModal: React.FC<GoogleEarthImportModalProps> = ({
  isOpen,
  onClose,
  onSelectParcel,
  currentParcelId
}) => {
  const [activeTab, setActiveTab] = useState<'farm' | 'presets' | 'custom' | 'geojson'>('farm');
  const [customName, setCustomName] = useState('Kyauktan Township Paddy Unit');
  const [customLat, setCustomLat] = useState('16.6341');
  const [customLon, setCustomLon] = useState('96.3289');
  const [customArea, setCustomArea] = useState('16.5');
  const [customEcoZone, setCustomEcoZone] = useState<GoogleEarthLandParcel['primaryEcoZone']>('lowland-delta');
  const [geoJsonError, setGeoJsonError] = useState('');
  const [geoJsonInput, setGeoJsonInput] = useState(`{
  "type": "Feature",
  "geometry": {
    "type": "Polygon",
    "coordinates": [
      [[96.3250, 16.6310], [96.3330, 16.6325], [96.3315, 16.6370], [96.3238, 16.6355], [96.3250, 16.6310]]
    ]
  },
  "properties": {
    "name": "Custom Google Earth Boundary",
    "crop": "Organic Lowland Rice"
  }
}`);

  if (!isOpen) return null;
  if (activeTab === 'farm') return <OnboardFarmDialog onClose={onClose} onDemoPresets={() => setActiveTab('presets')} />;

  const handleCustomImport = () => {
    const lat = parseFloat(customLat) || 16.8661;
    const lon = parseFloat(customLon) || 96.1951;
    const area = parseFloat(customArea) || 15.0;
    const newParcel = buildCustomGoogleEarthParcel(customName, lat, lon, area, customEcoZone);
    onSelectParcel(newParcel);
    onClose();
  };

  const handleGeoJsonImport = () => {
    try {
      setGeoJsonError('');
      const parsed = JSON.parse(geoJsonInput);
      const ring = parsed?.geometry?.coordinates?.[0];
      if (!Array.isArray(ring) || ring.length < 3 || !Array.isArray(ring[0]) || ring[0].length < 2) {
        setGeoJsonError('Expected a GeoJSON Polygon with at least 3 coordinate pairs.');
        return;
      }
      const lon = Number(ring[0][0]);
      const lat = Number(ring[0][1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        setGeoJsonError('Polygon coordinates must be valid WGS84 [lon, lat] numbers.');
        return;
      }
      const name = parsed.properties?.name || 'Imported GeoJSON Boundary';
      const newParcel = buildCustomGoogleEarthParcel(name, lat, lon, 20.0, 'lowland-delta');
      onSelectParcel(newParcel);
      onClose();
    } catch {
      setGeoJsonError('Invalid GeoJSON format. Please verify the coordinate polygon.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ge-importer-title"
        className="relative w-full max-w-4xl max-h-[90vh] flex flex-col bg-[var(--surface-base)] border border-[var(--border-default)] rounded-xl shadow-[var(--shadow-lg)] overflow-hidden text-[var(--text-primary)]"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-default)] bg-[var(--surface-raised)]">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-lg bg-[var(--accent-subtle)] border border-[var(--border-default)] text-[var(--accent)]">
              <Globe2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 id="ge-importer-title" className="text-base font-semibold text-[var(--text-primary)] tracking-tight">
                  Google Earth &amp; Geodata Land Area Importer
                </h3>
                <span className="px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-[var(--surface-sunken)] text-[var(--text-secondary)] border border-[var(--border-default)]">
                  Synthetic / GIS preview
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Import elevation, land-cover presets, and soil stratigraphy references into the scenario canvas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close importer"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex flex-wrap items-center gap-1 px-6 py-2 border-b border-[var(--border-subtle)] bg-[var(--surface-sunken)]">
          <button
            type="button"
            onClick={() => setActiveTab('farm')}
            className="py-2 px-3 text-xs rounded-md transition-colors flex items-center space-x-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <FolderUp className="w-3.5 h-3.5" />
            <span>Your farm files</span>
          </button>
          <span className="pl-3 pr-1 text-xs text-[var(--text-tertiary)]">Demo presets</span>
          <button
            type="button"
            aria-pressed={activeTab === 'presets'}
            onClick={() => setActiveTab('presets')}
            className={`py-2 px-3 text-xs rounded-md transition-colors flex items-center space-x-2 ${
              activeTab === 'presets'
                ? 'bg-[var(--surface-hover)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Example basins</span>
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'custom'}
            onClick={() => setActiveTab('custom')}
            className={`py-2 px-3 text-xs rounded-md transition-colors flex items-center space-x-2 ${
              activeTab === 'custom'
                ? 'bg-[var(--surface-hover)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Custom GPS Coordinates</span>
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'geojson'}
            onClick={() => setActiveTab('geojson')}
            className={`py-2 px-3 text-xs rounded-md transition-colors flex items-center space-x-2 ${
              activeTab === 'geojson'
                ? 'bg-[var(--surface-hover)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>GeoJSON Boundary Layer</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {activeTab === 'presets' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {REAL_WORLD_EARTH_PARCELS.map((p) => {
                const isSelected = p.id === currentParcelId;
                return (
                  <button
                    type="button"
                    key={p.id}
                    aria-pressed={isSelected}
                    onClick={() => {
                      onSelectParcel(p);
                      onClose();
                    }}
                    className={`w-full p-4 rounded-xl border text-left cursor-pointer transition-colors relative group ${
                      isSelected
                        ? 'bg-[var(--accent-subtle)] border-[var(--accent)]'
                        : 'bg-[var(--surface-raised)] hover:bg-[var(--surface-hover)] border-[var(--border-default)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors block">
                          {p.name}
                        </span>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {p.region} · {p.country}
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded bg-[var(--surface-sunken)] border border-[var(--border-default)] text-[var(--text-primary)] shrink-0">
                        {p.areaHectares} ha
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-[var(--border-subtle)] text-xs font-mono tabular-nums">
                      <div>
                        <span className="text-[var(--text-tertiary)] block text-[11px] font-sans">Centroid</span>
                        <span className="text-[var(--text-primary)]">
                          {p.centroid.lat.toFixed(2)}°, {p.centroid.lon.toFixed(2)}°
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--text-tertiary)] block text-[11px] font-sans">Elev range</span>
                        <span className="text-[var(--text-primary)]">
                          {p.elevationM.min}m – {p.elevationM.max}m
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--text-tertiary)] block text-[11px] font-sans">Wind speed</span>
                        <span className={p.weather.windSpeedMs > 5.5 ? 'text-[var(--status-error)] font-semibold' : 'text-[var(--status-valid)]'}>
                          {p.weather.windSpeedMs} m/s
                        </span>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between text-xs">
                      <span className="text-[var(--text-secondary)] truncate max-w-[240px]">
                        {p.soilSeries}
                      </span>
                      <span className="text-[var(--accent)] flex items-center space-x-1 font-medium">
                        <span>Load Basin</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {activeTab === 'custom' && (
            <div className="space-y-4 max-w-xl mx-auto bg-[var(--surface-raised)] p-5 rounded-xl border border-[var(--border-default)]">
              <div className="space-y-1">
                <label htmlFor="ge-custom-name" className="text-xs font-semibold text-[var(--text-secondary)]">Parcel Display Name</label>
                <input
                  id="ge-custom-name"
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full px-3 py-2 bg-[var(--surface-sunken)] border border-[var(--border-default)] rounded-lg text-xs text-[var(--text-primary)] focus-visible:border-[var(--accent)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="ge-custom-lat" className="text-xs font-semibold text-[var(--text-secondary)]">Latitude (WGS84)</label>
                  <input
                    id="ge-custom-lat"
                    type="number"
                    step="0.0001"
                    value={customLat}
                    onChange={(e) => setCustomLat(e.target.value)}
                    className="w-full px-3 py-2 bg-[var(--surface-sunken)] border border-[var(--border-default)] rounded-lg text-xs font-mono tabular-nums text-[var(--text-primary)] focus-visible:border-[var(--accent)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="ge-custom-lon" className="text-xs font-semibold text-[var(--text-secondary)]">Longitude (WGS84)</label>
                  <input
                    id="ge-custom-lon"
                    type="number"
                    step="0.0001"
                    value={customLon}
                    onChange={(e) => setCustomLon(e.target.value)}
                    className="w-full px-3 py-2 bg-[var(--surface-sunken)] border border-[var(--border-default)] rounded-lg text-xs font-mono tabular-nums text-[var(--text-primary)] focus-visible:border-[var(--accent)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="ge-custom-area" className="text-xs font-semibold text-[var(--text-secondary)]">Area (Hectares)</label>
                  <input
                    id="ge-custom-area"
                    type="number"
                    step="0.5"
                    value={customArea}
                    onChange={(e) => setCustomArea(e.target.value)}
                    className="w-full px-3 py-2 bg-[var(--surface-sunken)] border border-[var(--border-default)] rounded-lg text-xs font-mono tabular-nums text-[var(--text-primary)] focus-visible:border-[var(--accent)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="ge-custom-zone" className="text-xs font-semibold text-[var(--text-secondary)]">Topographic Terrain EcoZone</label>
                  <select
                    id="ge-custom-zone"
                    value={customEcoZone}
                    onChange={(e) => setCustomEcoZone(e.target.value as GoogleEarthLandParcel['primaryEcoZone'])}
                    className="w-full px-3 py-2 bg-[var(--surface-sunken)] border border-[var(--border-default)] rounded-lg text-xs text-[var(--text-primary)] focus-visible:border-[var(--accent)]"
                  >
                    <option value="lowland-delta">Lowland Delta Alluvial Plain</option>
                    <option value="volcanic-terrace">Volcanic Mountain Terraces</option>
                    <option value="mangrove-estuary">Coastal Mangrove &amp; Shrimp Estuary</option>
                    <option value="river-basin">Irrigated River Polder Basin</option>
                    <option value="highland-plateau">Highland Karst Plateau</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCustomImport}
                className="w-full mt-3 py-2.5 px-4 rounded-lg font-medium text-xs bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-[var(--accent-text)] flex items-center justify-center space-x-2 transition-colors"
              >
                <Compass className="w-4 h-4" />
                <span>Synthesize 3D Terrain &amp; Ingest Geodata</span>
              </button>
            </div>
          )}

          {activeTab === 'geojson' && (
            <div className="space-y-4 max-w-xl mx-auto bg-[var(--surface-raised)] p-5 rounded-xl border border-[var(--border-default)]">
              <div className="space-y-1">
                <label htmlFor="ge-geojson-input" className="text-xs font-semibold text-[var(--text-secondary)]">
                  GeoJSON Polygon Boundary Feature
                </label>
                <textarea
                  id="ge-geojson-input"
                  rows={8}
                  value={geoJsonInput}
                  onChange={(e) => {
                    setGeoJsonInput(e.target.value);
                    if (geoJsonError) setGeoJsonError('');
                  }}
                  className="w-full px-3 py-2 bg-[var(--surface-sunken)] border border-[var(--border-default)] rounded-lg text-xs font-mono text-[var(--text-primary)] focus-visible:border-[var(--accent)]"
                />
              </div>

              {geoJsonError && (
                <p role="alert" className="flex items-center gap-2 text-xs text-[var(--status-error)]">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{geoJsonError}</span>
                </p>
              )}

              <button
                type="button"
                onClick={handleGeoJsonImport}
                className="w-full py-2.5 px-4 rounded-lg font-medium text-xs bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-[var(--accent-text)] flex items-center justify-center space-x-2 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Parse Boundary &amp; Mount Land Model</span>
              </button>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 border-t border-[var(--border-default)] bg-[var(--surface-raised)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
          <div className="flex items-center space-x-4">
            <span className="flex items-center space-x-1.5">
              <Layers className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>ISRIC SoilGrids 2.0 (250m)</span>
            </span>
            <span className="flex items-center space-x-1.5">
              <Ruler className="w-3.5 h-3.5 text-[var(--status-valid)]" />
              <span>Relief: synthetic preview, no DEM</span>
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] transition-colors text-xs"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
