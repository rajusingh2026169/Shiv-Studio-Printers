import React, { useState, useEffect, useRef } from 'react';
import { auth } from '../firebase';
import {
  Link2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  Film,
  Sparkles
} from 'lucide-react';
import { VideoItem } from '../types';
import { STUDIO_IMAGES } from '../assets/studioAssets';
import {
  parseExternalVideoUrl,
  validateExternalVideoUrl,
  uploadThumbnailResumable
} from '../utils/videoUtils';
import { saveVideoMetadata } from '../utils/videoService';
import { ImageField } from './ImageField';
import { VideoPlayer } from './VideoPlayer';

interface VideoLinkFormProps {
  defaultCategory?: string;
  entityId?: string;
  editingVideo?: VideoItem | null;
  onSaveComplete?: (video: VideoItem) => void;
  onCancel?: () => void;
  className?: string;
}

const FILM_CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: 'Cinematic Films', label: 'Cinematic Films' },
  { value: 'Wedding', label: 'Wedding' },
  { value: 'Pre-Wedding', label: 'Pre-Wedding' },
  { value: 'Engagement', label: 'Engagement' },
  { value: 'Birthday', label: 'Birthday' },
  { value: 'Maternity', label: 'Maternity' },
  { value: 'Baby', label: 'Baby' },
  { value: 'Events', label: 'Events' },
  { value: 'gallery', label: 'Gallery Videos' },
  { value: 'portfolio', label: 'Portfolio' },
  { value: 'products', label: 'Product Videos' },
  { value: 'services', label: 'Service Videos' }
];

export const VideoLinkForm: React.FC<VideoLinkFormProps> = ({
  defaultCategory = 'Cinematic Films',
  entityId = '',
  editingVideo = null,
  onSaveComplete,
  onCancel,
  className = ''
}) => {
  const [title, setTitle] = useState<string>(editingVideo?.title || '');
  const [videoUrl, setVideoUrl] = useState<string>(editingVideo?.videoUrl || '');
  const [thumbnailUrl, setThumbnailUrl] = useState<string>(editingVideo?.thumbnailUrl || '');
  const [category, setCategory] = useState<string>(
    editingVideo?.category || (defaultCategory === 'all' ? 'Cinematic Films' : defaultCategory)
  );
  const [description, setDescription] = useState<string>(editingVideo?.description || '');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const lastAutoThumbRef = useRef<string>('');

  useEffect(() => {
    if (editingVideo) {
      setTitle(editingVideo.title || '');
      setVideoUrl(editingVideo.videoUrl || '');
      setThumbnailUrl(editingVideo.thumbnailUrl || '');
      setCategory(editingVideo.category || 'Cinematic Films');
      setDescription(editingVideo.description || '');
      lastAutoThumbRef.current = '';
      setError(null);
    } else {
      setTitle('');
      setVideoUrl('');
      setThumbnailUrl('');
      setCategory(defaultCategory === 'all' || defaultCategory === 'gallery' ? 'Cinematic Films' : defaultCategory);
      setDescription('');
      lastAutoThumbRef.current = '';
      setError(null);
    }
  }, [editingVideo, defaultCategory]);

  const parsedVideo = videoUrl.trim() ? parseExternalVideoUrl(videoUrl) : null;
  const hasInvalidUrl = Boolean(videoUrl.trim() && !parsedVideo);

  const handleVideoUrlChange = (nextUrl: string) => {
    setVideoUrl(nextUrl);
    if (error) setError(null);
    const nextParsed = parseExternalVideoUrl(nextUrl);
    const suggested = nextParsed?.suggestedThumbnailUrl || '';
    if (suggested && (!thumbnailUrl.trim() || thumbnailUrl.trim() === lastAutoThumbRef.current)) {
      setThumbnailUrl(suggested);
      lastAutoThumbRef.current = suggested;
    }
  };

  const handleUseSuggestedThumbnail = () => {
    if (parsedVideo?.suggestedThumbnailUrl) {
      setThumbnailUrl(parsedVideo.suggestedThumbnailUrl);
      lastAutoThumbRef.current = parsedVideo.suggestedThumbnailUrl;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Please enter a film title.');
      return;
    }
    if (trimmedTitle.length > 300) {
      setError('Film title must be 300 characters or fewer.');
      return;
    }

    let validated;
    try {
      validated = validateExternalVideoUrl(videoUrl);
    } catch (err: any) {
      setError(err?.message || 'Please enter a valid video link.');
      return;
    }

    if (validated.originalUrl.length > 2048) {
      setError('Video URL is too long (maximum 2048 characters).');
      return;
    }

    if (description.trim().length > 3000) {
      setError('Description must be 3000 characters or fewer.');
      return;
    }

    setIsSaving(true);
    try {
      let finalThumbUrl = thumbnailUrl.trim();

      if (finalThumbUrl.startsWith('data:') || finalThumbUrl.length > 2000) {
        finalThumbUrl = await uploadThumbnailResumable(finalThumbUrl, category || 'gallery');
      } else if (finalThumbUrl.startsWith('blob:')) {
        finalThumbUrl = '';
      }

      if (!finalThumbUrl) {
        finalThumbUrl = validated.suggestedThumbnailUrl || STUDIO_IMAGES.cinematicDrone;
      }

      // Enforce safe HTTP/HTTPS/fsmedia//uploads/ thumbnail URL
      const isValidThumb =
        finalThumbUrl.startsWith('https://') ||
        finalThumbUrl.startsWith('http://') ||
        finalThumbUrl.startsWith('fsmedia://') ||
        finalThumbUrl.startsWith('/uploads/') ||
        finalThumbUrl.startsWith('/assets/') ||
        finalThumbUrl === STUDIO_IMAGES.cinematicDrone;

      if (!isValidThumb) {
        throw new Error('Thumbnail image URL must start with https:// or http:// (or upload an image file).');
      }

      const currentUserEmail = auth.currentUser?.email || auth.currentUser?.uid || 'admin';

      const saved = await saveVideoMetadata({
        id: editingVideo?.id,
        title: trimmedTitle,
        description: description.trim(),
        category: category || 'Cinematic Films',
        videoUrl: validated.originalUrl,
        thumbnailUrl: finalThumbUrl,
        duration: editingVideo?.duration ?? '',
        fileSize: validated.providerLabel,
        uploadedBy: editingVideo?.uploadedBy || currentUserEmail,
        status: editingVideo?.status || 'active',
        entityId: entityId || editingVideo?.entityId || '',
        order: editingVideo?.order,
        views: editingVideo?.views,
        createdAt: editingVideo?.createdAt
      });

      if (onSaveComplete) {
        onSaveComplete(saved);
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to save video link to Firestore.';
      setError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 shadow-2xl space-y-6 ${className}`}
    >
      {/* Header */}
      <div className="flex items-start sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 shrink-0 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
            <Link2 className="w-5 h-5 text-amber-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-white truncate">
              {editingVideo ? 'Edit Video Link' : 'Add Film via Video Link'}
            </h2>
            <p className="text-xs text-slate-400">
              Supports YouTube, YouTube Shorts, Vimeo, and Direct MP4 URLs
            </p>
          </div>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="p-2 shrink-0 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-2xl flex items-start gap-2.5 text-rose-300 text-xs">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Responsive Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Column: Video URL & Live Preview + Thumbnail */}
        <div className="space-y-5">
          {/* Video URL Input */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="film-video-url"
                className="text-xs font-semibold text-slate-300 uppercase tracking-wider"
              >
                Video URL <span className="text-amber-400">*</span>
              </label>
              {parsedVideo && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  {parsedVideo.providerLabel}
                </span>
              )}
            </div>

            <input
              id="film-video-url"
              type="url"
              required
              maxLength={2048}
              value={videoUrl}
              disabled={isSaving}
              onChange={(e) => handleVideoUrlChange(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or Vimeo / .mp4 link"
              className={`w-full bg-slate-950 border rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none transition-colors disabled:opacity-50 ${
                hasInvalidUrl
                  ? 'border-rose-500/60 focus:border-rose-400'
                  : parsedVideo
                    ? 'border-emerald-500/50 focus:border-emerald-400'
                    : 'border-slate-800 focus:border-amber-400/60'
              }`}
            />

            {hasInvalidUrl ? (
              <p className="text-[11px] text-rose-400">
                Unsupported URL. Enter a valid YouTube, YouTube Shorts, Vimeo, or direct .mp4 link (https:// or http://).
              </p>
            ) : (
              <p className="text-[11px] text-slate-500">
                External links are saved directly to Firestore — no video file is uploaded to Storage.
              </p>
            )}
          </div>

          {/* Live Video Preview */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-300 block">
              Live Video Preview
            </label>
            {parsedVideo ? (
              <VideoPlayer
                src={parsedVideo.originalUrl}
                poster={thumbnailUrl || parsedVideo.suggestedThumbnailUrl || ''}
                title={title}
                description={description}
              />
            ) : (
              <div className="aspect-video rounded-2xl border-2 border-dashed border-slate-800 bg-slate-950/60 flex flex-col items-center justify-center p-6 text-center space-y-2">
                <Film className="w-8 h-8 text-slate-600" />
                <p className="text-xs font-medium text-slate-400">
                  Paste a supported video link above to preview it here
                </p>
                <p className="text-[11px] text-slate-500">
                  YouTube • YouTube Shorts • Vimeo • Direct MP4
                </p>
              </div>
            )}
          </div>

          {/* Thumbnail Image URL or Upload */}
          <div className="space-y-2">
            {parsedVideo?.suggestedThumbnailUrl && thumbnailUrl !== parsedVideo.suggestedThumbnailUrl && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleUseSuggestedThumbnail}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-400 hover:text-amber-300 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Use Auto YouTube Thumbnail</span>
                </button>
              </div>
            )}
            <ImageField
              value={thumbnailUrl}
              onChange={(url) => {
                setThumbnailUrl(url);
                if (url !== lastAutoThumbRef.current) {
                  lastAutoThumbRef.current = '';
                }
              }}
              storagePath="thumbnails"
              label="Thumbnail Image URL or Upload"
              recommendedSize="1280×720 (16:9 HD thumbnail)"
            />
          </div>
        </div>

        {/* Right Column: Film Metadata */}
        <div className="space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider block">
              Film Information
            </label>

            {/* Film Title */}
            <div>
              <label
                htmlFor="film-title"
                className="text-xs font-semibold text-slate-300 block mb-1.5"
              >
                Film Title <span className="text-amber-400">*</span>
              </label>
              <input
                id="film-title"
                type="text"
                required
                maxLength={300}
                value={title}
                disabled={isSaving}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Royal Wedding Highlight Film 2026"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400/60 transition-colors disabled:opacity-50"
              />
            </div>

            {/* Category */}
            <div>
              <label
                htmlFor="film-category"
                className="text-xs font-semibold text-slate-300 block mb-1.5"
              >
                Category <span className="text-amber-400">*</span>
              </label>
              <select
                id="film-category"
                value={category}
                disabled={isSaving}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400/60 transition-colors disabled:opacity-50"
              >
                {FILM_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-slate-950 text-white">
                    {opt.label}
                  </option>
                ))}
                {!FILM_CATEGORY_OPTIONS.some((o) => o.value === category) && category && (
                  <option value={category} className="bg-slate-950 text-white">
                    {category}
                  </option>
                )}
              </select>
            </div>

            {/* Description (Optional) */}
            <div>
              <label
                htmlFor="film-description"
                className="text-xs font-semibold text-slate-300 block mb-1.5"
              >
                Description (Optional)
              </label>
              <textarea
                id="film-description"
                rows={5}
                maxLength={3000}
                value={description}
                disabled={isSaving}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Add wedding couple details, location, or highlights about this film..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400/60 transition-colors disabled:opacity-50 resize-y"
              />
            </div>

            {/* Supported Links Reference */}
            <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-2xl space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                Supported Video Links
              </p>
              <ul className="text-xs text-slate-400 space-y-1">
                <li>• YouTube (<span className="font-mono text-slate-300">youtube.com/watch?v=...</span> or <span className="font-mono text-slate-300">youtu.be/...</span>)</li>
                <li>• YouTube Shorts (<span className="font-mono text-slate-300">youtube.com/shorts/...</span>)</li>
                <li>• Vimeo (<span className="font-mono text-slate-300">vimeo.com/123456789</span>)</li>
                <li>• Direct MP4 (<span className="font-mono text-slate-300">https://.../video.mp4</span>)</li>
              </ul>
            </div>
          </div>

          {/* Action Footer */}
          <div className="pt-4 border-t border-slate-800 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3">
            {onCancel && (
              <button
                type="button"
                disabled={isSaving}
                onClick={onCancel}
                className="w-full sm:w-auto px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl border border-slate-700 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
            )}

            <button
              type="submit"
              disabled={isSaving || !title.trim() || !parsedVideo}
              className="w-full sm:w-auto px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSaving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Saving to Firestore...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingVideo ? 'Save Changes' : 'Save Video Link'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
};
