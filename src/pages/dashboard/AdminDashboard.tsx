import React, { useState, useEffect } from 'react';
import JSZip from 'jszip';
import { useNavigate } from 'react-router-dom';
import { collection, getDocs, doc, setDoc, updateDoc, deleteDoc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { db, seedDatabaseIfNeeded, OperationType, handleFirestoreError } from '../../firebase';
import { Order, Booking, ProductItem, Expense, ServiceItem, GalleryItem, OfferItem, ReviewItem, UserProfile, BlogItem } from '../../types';
import { STUDIO_IMAGES, getImageForSlugOrCategory } from '../../assets/studioAssets';
import { buildWhatsAppUrl } from '../../components/WhatsAppButton';
import { uploadBase64ToStorage } from '../../utils/imageUploader';
import { isEphemeralMediaUrl } from '../../utils/mediaResolver';
import { StudioImage } from '../../components/StudioMedia';
import { fetchFirestoreMediaBlob, isFsMediaUrl } from '../../utils/firestoreMediaStore';
import { 
  TrendingUp, 
  ShoppingBag, 
  CalendarDays, 
  Layers, 
  Trash2, 
  Plus, 
  Edit3, 
  AlertTriangle,
  FileText,
  Camera,
  Globe,
  Tag,
  MessageSquare,
  Users,
  Inbox,
  Image as ImageIcon,
  UserCheck,
  Sliders,
  DollarSign,
  Download,
  FolderArchive,
  Film,
  Gift,
  Loader2,
  Package,
  LogOut,
  MessageCircle
} from 'lucide-react';
import { InvoiceModal } from '../../components/InvoiceModal';
import { OrderMessageModal } from '../../components/OrderMessageModal';
import { downloadOriginalFile, getStoredOriginalBlob } from '../../utils/clientPhotoUploader';
import { ImageField } from '../../components/ImageField';
import { MultiImageField } from '../../components/MultiImageField';
import { AdminCouponManager } from '../../components/AdminCouponManager';
import { AdminWeddingCardManager } from '../../components/AdminWeddingCardManager';
import { AdminVideoManager } from '../../components/AdminVideoManager';
import { AdminOfferBannerManager } from '../../components/AdminOfferBannerManager';
import { AdminPackageManager } from '../../components/AdminPackageManager';
import { AdminProfilePanel } from '../../components/AdminProfilePanel';
import { useAuth } from '../../context/AuthContext';
import { 
  saveProductImages, 
  getProductImages, 
  prepareCleanProductDoc, 
  autoMigrateExistingProducts 
} from '../../utils/productService';

// Modular Feature Flag: Video Upload & Management enabled
const ENABLE_VIDEO_MANAGEMENT = true;

export const AdminDashboard: React.FC = () => {
  const { currentUser, userProfile, isAdmin, logout } = useAuth();

  const reportPermissionError = (err: unknown, op: OperationType, path: string) => {
    const code = (err as { code?: string })?.code;
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
      try {
        handleFirestoreError(err, op, path);
      } catch {
        // Structured FirestoreErrorInfo logged to console
      }
    }
  };
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);

  // Selected Order for Messaging Modal
  const [selectedOrderForMessage, setSelectedOrderForMessage] = useState<Order | null>(null);
  const [isMessageModalOpen, setIsMessageModalOpen] = useState<boolean>(false);
  const [unreadOrderMap, setUnreadOrderMap] = useState<Record<string, boolean>>({});

  // Extended Product Fields State
  const [pSku, setPSku] = useState('');
  const [pBarcode, setPBarcode] = useState('');
  const [pQrCode, setPQrCode] = useState('');
  const [pBrand, setPBrand] = useState('');
  const [pStatus, setPStatus] = useState<'Active' | 'Inactive'>('Active');
  const [pCostPrice, setPCostPrice] = useState<number>(0);
  const [pGstPercent, setPGstPercent] = useState<number>(18);
  const [pEnableGst, setPEnableGst] = useState<boolean>(true);
  const [pGstIncludedInPrice, setPGstIncludedInPrice] = useState<boolean>(true);
  const [pHsnCode, setPHsnCode] = useState('');
  const [pMinStock, setPMinStock] = useState<number>(5);
  const [pUnit, setPUnit] = useState<'Piece' | 'Pack' | 'Box' | 'Set'>('Piece');
  const [pTrackInventory, setPTrackInventory] = useState<boolean>(true);
  const [pShortDescription, setPShortDescription] = useState('');
  
  // Specifications
  const [pSpecMaterial, setPSpecMaterial] = useState('');
  const [pSpecSize, setPSpecSize] = useState('');
  const [pSpecWeight, setPSpecWeight] = useState('');
  const [pSpecColor, setPSicolor] = useState('');
  const [pSpecFinish, setPSpecFinish] = useState('');
  const [pSpecWarranty, setPSpecWarranty] = useState('');
  const [pSpecPowerSource, setPSpecPowerSource] = useState('');
  const [pCustomSpecs, setPCustomSpecs] = useState<{ key: string; value: string }[]>([]);

  // Variants & Frame Size Manager
  const [pVariants, setPVariants] = useState<ProductItem['variants']>([]);
  const [newVarName, setNewVarName] = useState('');
  const [newVarSku, setNewVarSku] = useState('');
  const [newVarPrice, setNewVarPrice] = useState('');
  const [newVarDiscountPrice, setNewVarDiscountPrice] = useState('');
  const [newVarStock, setNewVarStock] = useState('10');
  const [previewSelectedVariantId, setPreviewSelectedVariantId] = useState<string>('');

  const STANDARD_FRAME_SIZES: { name: string; defaultPrice: number }[] = [
    { name: '8×10 Inch', defaultPrice: 399 },
    { name: '10×12 Inch', defaultPrice: 549 },
    { name: '12×8 Inch', defaultPrice: 549 },
    { name: '12×18 Inch', defaultPrice: 899 },
    { name: '16×20 Inch', defaultPrice: 1299 },
    { name: '20×24 Inch', defaultPrice: 1799 },
    { name: '24×36 Inch', defaultPrice: 2699 }
  ];

  // Customization
  const [pCustPhotoRequired, setPCustPhotoRequired] = useState<boolean>(false);
  const [pCustNamePrinting, setPCustNamePrinting] = useState<boolean>(false);
  const [pCustText, setPCustText] = useState<boolean>(false);
  const [pCustDatePrinting, setPCustDatePrinting] = useState<boolean>(false);
  const [pCustUploadDesign, setPCustUploadDesign] = useState<boolean>(false);

  // Delivery
  const [pDeliveryTime, setPDeliveryTime] = useState<'1 Day' | '2 Days' | '3 Days' | '5 Days' | 'Custom'>('1 Day');
  const [pShippingWeight, setPShippingWeight] = useState<number>(0);
  const [pShippingCharge, setPShippingCharge] = useState<number>(0);
  const [pFreeShipping, setPFreeShipping] = useState<boolean>(true);
  const [pEnableShipping, setPEnableShipping] = useState<boolean>(true);

  // SEO
  const [pMetaTitle, setPMetaTitle] = useState('');
  const [pMetaDescription, setPMetaDescription] = useState('');
  const [pSlug, setPSlug] = useState('');

  // Labels
  const [pLabelFeatured, setPLabelFeatured] = useState(false);
  const [pLabelBestSeller, setPLabelBestSeller] = useState(false);
  const [pLabelTrending, setPLabelTrending] = useState(false);
  const [pLabelNewArrival, setPLabelNewArrival] = useState(false);
  const [pLabelHotDeal, setPLabelHotDeal] = useState(false);
  const [pLabelLimitedStock, setPLabelLimitedStock] = useState(false);

  // Search keyword & modal state
  const [productSearch, setProductSearch] = useState('');
  const [pDrawerTab, setPDrawerTab] = useState<'basic' | 'pricing' | 'customization' | 'variants' | 'delivery' | 'seo' | 'preview'>('basic');
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [offers, setOffers] = useState<OfferItem[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [inquiries, setInquiries] = useState<any[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  
  // Saving states for fast visual user feedback
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isSavingService, setIsSavingService] = useState(false);
  const [isSavingGallery, setIsSavingGallery] = useState(false);
  const [isSavingOffer, setIsSavingOffer] = useState(false);
  const [isSavingReview, setIsSavingReview] = useState(false);
  const [isSavingBlog, setIsSavingBlog] = useState(false);
  
  const [activeTab, setActiveTab] = useState<
    'analytics' | 'website' | 'services' | 'packages' | 'products' | 'wedding-cards' | 'bookings' | 'orders' | 'expenses' | 'gallery' | 'videos' | 'offers' | 'offer-banners' | 'reviews' | 'customers' | 'inquiries' | 'blogs' | 'profile'
  >('analytics');

  // Website Settings State
  const [settings, setSettings] = useState<any>({
    studioName: 'SHIV STUDIO',
    tagline: 'Capturing Moments, Creating Memories.',
    creativeBrand: 'Arvind Creation',
    instagramHandle: 'Shiv_photography_officel',
    instagramUrl: 'https://www.instagram.com/Shiv_photography_officel/',
    phone: '+91 7905256355, +91 8765706396',
    email: 'shivsharan52796@gmail.com',
    address: 'Kishanpur Road Over Bridge, Khaga, Fatehpur, Uttar Pradesh, India – 212655',
    officeHours: 'Monday - Sunday: 09:00 AM - 09:00 PM',
    gstNumber: '09AAAAA1111A1Z1',
    bankName: 'State Bank of India',
    bankAccount: '123456789012',
    bankIfsc: 'SBIN0001234',
    upiId: 'shivsharan52796@okaxis',
    whatsappNumber: '+917905256355',
    googleMapUrl: 'https://maps.google.com/maps?q=Kishanpur%20Road,%20Khaga,%20Fatehpur,%20Uttar%20Pradesh%20212655&t=&z=15&ie=UTF8&iwloc=&output=embed',
    googleBusinessUrl: 'https://maps.google.com/?q=Shiv+Studio+Khaga+Fatehpur+212655',
    heroTitle: 'WE CAPTURE YOUR BEST MOMENTS.',
    heroSubtitle: 'Turning Your Precious Moments Into Timeless Memories.',
    welcomeText: 'Capturing Moments, Creating Memories.',
    aboutTitle: 'Crafting Timeless Visual Legacy in Khaga, Fatehpur',
    aboutDescription: 'SHIV STUDIO is an established photography, cinematic filmmaking, album design, and custom print house in Khaga, Fatehpur. Together with our creative division Arvind Creation, we pair calibrated full-frame cameras and aerial cinema rigs with museum-grade photo frames and bespoke albums.',
    footerText: '© SHIV STUDIO — Creative Brand: Arvind Creation. All Rights Reserved.',
    seoTitle: 'SHIV STUDIO | Capturing Moments, Creating Memories — Khaga, Fatehpur',
    seoDescription: 'SHIV STUDIO (Arvind Creation) — Wedding Photography, Pre-Wedding Shoots, Cinematic Videography, Drone Coverage, Custom Photo Frames & Albums in Khaga, Fatehpur UP 212655.',
    seoKeywords: 'Shiv Studio, Khaga, Fatehpur, Wedding Photography, Pre-Wedding, Cinematic Video, Drone, Photo Frames, Album Design, Arvind Creation',
    canonicalDomain: 'https://shiv-studio.vercel.app',
    instagramGallery: []
  });

  // Invoice Receipt Modal
  const [selectedDoc, setSelectedDoc] = useState<Order | Booking | null>(null);
  const [selectedType, setSelectedType] = useState<'order' | 'booking'>('order');

  // Modal Controls
  const [showProductModal, setShowProductModal] = useState(false);
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [editingTeamMemberIndex, setEditingTeamMemberIndex] = useState<number | null>(null);
  const [teamMemberName, setTeamMemberName] = useState('');
  const [teamMemberRole, setTeamMemberRole] = useState('');

  // Custom Confirm Dialog Modal State
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {}
  });

  const triggerConfirm = (title: string, message: string, onConfirm: () => void) => {
    setConfirmDialog({
      isOpen: true,
      title,
      message,
      onConfirm: () => {
        onConfirm();
        setConfirmDialog(prev => ({ ...prev, isOpen: false }));
      }
    });
  };
  
  // Bulk download tracking state
  const [downloadingOrderId, setDownloadingOrderId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<string>('');

  // Product CRUD fields
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pCategory, setPCategory] = useState('Photo Frame');
  const [pPrice, setPPrice] = useState(0);
  const [pDiscountPrice, setPDiscountPrice] = useState(0);
  const [pStock, setPStock] = useState(10);
  const [pDescription, setPDescription] = useState('');
  const [pImage, setPImage] = useState('');
  const [pImages, setPImages] = useState<string[]>([]);

  // Service CRUD fields
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [sTitle, setSTitle] = useState('');
  const [sSlug, setSSlug] = useState('');
  const [sCategory, setSCategory] = useState<'Photography' | 'Printing' | 'Videography' | 'Design' | string>('Photography');
  const [sShortDescription, setSShortDescription] = useState('');
  const [sDescription, setSDescription] = useState('');
  const [sDeliverablesText, setSDeliverablesText] = useState('');
  const [sPrice, setSPrice] = useState(0);
  const [sImage, setSImage] = useState('');
  const [sIsPublished, setSIsPublished] = useState<boolean>(true);
  const [sEnableGst, setSEnableGst] = useState<boolean>(true);
  const [sGstPercent, setSGstPercent] = useState<number>(18);
  const [sGstIncludedInPrice, setSGstIncludedInPrice] = useState<boolean>(true);

  // Gallery CRUD fields
  const [editingGallery, setEditingGallery] = useState<GalleryItem | null>(null);
  const [gTitle, setGTitle] = useState('');
  const [gCategory, setGCategory] = useState<string>('Wedding');
  const [gImageUrl, setGImageUrl] = useState('');
  const [gIsFeatured, setGIsFeatured] = useState(false);

  // Offer CRUD fields
  const [editingOffer, setEditingOffer] = useState<OfferItem | null>(null);
  const [oTitle, setOTitle] = useState('');
  const [oDescription, setODescription] = useState('');
  const [oCode, setOCode] = useState('');
  const [oDiscountPercent, setODiscountPercent] = useState(10);
  const [oImage, setOImage] = useState('');

  // Review CRUD fields
  const [editingReview, setEditingReview] = useState<ReviewItem | null>(null);
  const [rCustomerName, setRCustomerName] = useState('');
  const [rRating, setRRating] = useState(5);
  const [rComment, setRComment] = useState('');
  const [rReply, setRReply] = useState('');
  const [rServiceCategory, setRServiceCategory] = useState('Wedding Photography');
  const [rIsPublished, setRIsPublished] = useState(true);

  // Blog CRUD fields
  const [blogs, setBlogs] = useState<BlogItem[]>([]);
  const [showBlogModal, setShowBlogModal] = useState(false);
  const [editingBlog, setEditingBlog] = useState<BlogItem | null>(null);
  const [bTitle, setBTitle] = useState('');
  const [bExcerpt, setBExcerpt] = useState('');
  const [bContent, setBContent] = useState('');
  const [bCategory, setBCategory] = useState<'Photography' | 'Printing' | 'News'>('Photography');
  const [bImage, setBImage] = useState('');
  const [bAuthor, setBAuthor] = useState('');

  // Expense Fields
  const [expCategory, setExpCategory] = useState<'Rent' | 'Salary' | 'Electricity' | 'Equipment' | 'Printing Material' | 'Travel' | 'Maintenance' | 'Other'>('Printing Material');
  const [expAmount, setExpAmount] = useState(0);
  const [expDesc, setExpDesc] = useState('');

  // Selected Customer Details Modal
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);

  useEffect(() => {
    if (!currentUser || !isAdmin()) return;

    seedDatabaseIfNeeded().catch(() => {});
    autoMigrateExistingProducts().catch(err => console.error(err));
    fetchDashboardData();

    // Subscribe to Firestore 'products' collection in real-time
    const unsubscribeProducts = onSnapshot(collection(db, 'products'), (snap) => {
      if (snap.metadata.fromCache) {
        console.log('[Data Source: Local Cache] Loaded products in AdminDashboard:', snap.docs.length);
      } else {
        console.log('[Data Source: Firestore] Loaded products in AdminDashboard:', snap.docs.length);
      }
      const loaded = snap.docs.map(d => ({ id: d.id, ...d.data() } as ProductItem));
      setProducts(loaded);
    }, (err) => {
      console.error('[Data Source Error] Admin products listener error:', err);
      reportPermissionError(err, OperationType.LIST, 'products');
    });

    // Subscribe to unread messages from customers
    const messagesRef = collection(db, 'messages');
    const qMsg = query(messagesRef, where('senderType', '==', 'customer'), where('read', '==', false));
    const unsubscribeMessages = onSnapshot(qMsg, (snap) => {
      const map: Record<string, boolean> = {};
      snap.docs.forEach(d => {
        const data = d.data();
        if (data.orderId) map[data.orderId] = true;
      });
      setUnreadOrderMap(map);
    }, (err) => {
      console.warn('Unread messages listener error:', err);
      reportPermissionError(err, OperationType.LIST, 'messages');
    });

    return () => {
      unsubscribeProducts();
      unsubscribeMessages();
    };
  }, [currentUser, userProfile]);

  const fetchDashboardData = async () => {
    try {
      const [
        ordersSnap,
        bookingsSnap,
        productsSnap,
        expensesSnap,
        servicesSnap,
        gallerySnap,
        offersSnap,
        reviewsSnap,
        blogsSnap,
        inquiriesSnap,
        usersSnap,
        settingsDoc
      ] = await Promise.all([
        getDocs(collection(db, 'orders')),
        getDocs(collection(db, 'bookings')),
        getDocs(collection(db, 'products')),
        getDocs(collection(db, 'expenses')),
        getDocs(collection(db, 'services')),
        getDocs(collection(db, 'gallery')),
        getDocs(collection(db, 'offers')),
        getDocs(collection(db, 'reviews')),
        getDocs(collection(db, 'blogs')),
        getDocs(collection(db, 'inquiries')),
        getDocs(collection(db, 'users')),
        getDoc(doc(db, 'website_settings', 'studio'))
      ]);

      setOrders(ordersSnap.docs.map(d => ({ id: d.id, ...d.data() } as Order)));
      setBookings(bookingsSnap.docs.map(d => ({ id: d.id, ...d.data() } as Booking)));
      setProducts(productsSnap.docs.map(d => ({ id: d.id, ...d.data() } as ProductItem)));
      setExpenses(expensesSnap.docs.map(d => ({ id: d.id, ...d.data() } as Expense)));
      setServices(servicesSnap.docs.map(d => ({ id: d.id, ...d.data() } as ServiceItem)));
      setGallery(gallerySnap.docs.map(d => ({ id: d.id, ...d.data() } as GalleryItem)));
      setOffers(offersSnap.docs.map(d => ({ id: d.id, ...d.data() } as OfferItem)));
      setReviews(reviewsSnap.docs.map(d => ({ id: d.id, ...d.data() } as ReviewItem)));
      setBlogs(blogsSnap.docs.map(d => ({ id: d.id, ...d.data() } as BlogItem)));
      setInquiries(inquiriesSnap.docs.map(d => ({ id: d.id, ...d.data() } as any)));
      setUsers(usersSnap.docs.map(d => ({ uid: d.id, ...d.data() } as UserProfile)));

      if (settingsDoc.exists()) {
        setSettings((prev: any) => ({ ...prev, ...settingsDoc.data() }));
      }
    } catch (err) {
      console.error('Error fetching dashboard data:', err);
      reportPermissionError(err, OperationType.LIST, 'admin-dashboard');
    }
  };

  // Calculations
  const totalSales = orders.reduce((acc, o) => acc + (o.status !== 'Cancelled' ? o.total : 0), 0);
  const totalExpenses = expenses.reduce((acc, e) => acc + e.amount, 0);
  const netProfit = totalSales - totalExpenses;
  const pendingOrders = orders.filter(o => o.status === 'Pending').length;
  const completedOrders = orders.filter(o => o.status === 'Delivered').length;
  const newInquiriesCount = inquiries.filter(i => !i.status || i.status === 'New' || i.status === 'Pending').length;
  const confirmedBookingsCount = bookings.filter(b => b.status === 'Confirmed' || b.status === 'Approved').length;
  const completedBookingsCount = bookings.filter(b => b.status === 'Completed').length;

  // Save Settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      const payload = { ...settings, updatedAt: new Date().toISOString() };
      await Promise.all([
        setDoc(doc(db, 'website_settings', 'studio'), payload, { merge: true }),
        setDoc(doc(db, 'settings', 'studio'), payload, { merge: true })
      ]);
      setSettings(payload);
      alert('Website Settings updated successfully! Refresh the page to see live updates.');
      fetchDashboardData();
    } catch (err) {
      console.error(err);
      reportPermissionError(err, OperationType.WRITE, 'website_settings/studio');
      alert('Error updating settings.');
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Booking Approve / Complete
  const handleUpdateBookingStatus = async (bookingId: string, status: Booking['status']) => {
    try {
      const bookingRef = doc(db, 'bookings', bookingId);
      await updateDoc(bookingRef, { status });
      alert(`Booking ${status.toLowerCase()} successfully!`);
      fetchDashboardData();
    } catch (err) {
      console.error(err);
      reportPermissionError(err, OperationType.UPDATE, `bookings/${bookingId}`);
    }
  };

  const handleAssignPhotographer = async (bookingId: string, photographerId: string) => {
    try {
      const staff = users.find(u => u.uid === photographerId);
      if (!staff) return;
      const bookingRef = doc(db, 'bookings', bookingId);
      await updateDoc(bookingRef, {
        photographerId,
        photographerName: staff.fullName
      });
      alert(`Assigned ${staff.fullName} to this shoot booking.`);
      fetchDashboardData();
    } catch (err) {
      console.error(err);
      reportPermissionError(err, OperationType.UPDATE, `bookings/${bookingId}`);
    }
  };

  // Order Pipeline State Dropdown
  const handleUpdateOrderStatus = async (orderId: string, status: Order['status']) => {
    try {
      const orderRef = doc(db, 'orders', orderId);
      await updateDoc(orderRef, { status });
      alert(`Order updated to pipeline stage: ${status}`);
      fetchDashboardData();
    } catch (err) {
      console.error(err);
      reportPermissionError(err, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  // Bulk Download photos as a single ZIP archive
  const handleBulkDownload = async (orderId: string, customerName: string, files: any) => {
    try {
      setDownloadingOrderId(orderId);
      setDownloadProgress('Starting...');

      const fileList: { url: string; name: string }[] = [];
      if (Array.isArray(files)) {
        files.forEach((f) => {
          const resolvedUrl = f && typeof f === 'object' ? (f.originalFileUrl || f.url) : '';
          const resolvedName = f && typeof f === 'object' ? (f.originalFileName || f.name || 'custom_image.jpg') : 'custom_image.jpg';
          if (resolvedUrl) {
            fileList.push({ url: resolvedUrl, name: resolvedName });
          } else if (typeof f === 'string') {
            fileList.push({ url: f, name: f.split('/').pop()?.split('?')[0] || 'custom_image.jpg' });
          }
        });
      } else if (typeof files === 'string' && files.trim() !== '') {
        fileList.push({ url: files, name: files.split('/').pop()?.split('?')[0] || 'custom_image.jpg' });
      }

      if (fileList.length === 0) {
        alert('No downloadable files associated with this order.');
        setDownloadingOrderId(null);
        return;
      }

      const zip = new JSZip();
      let succeededCount = 0;

      for (let i = 0; i < fileList.length; i++) {
        const fileInfo = fileList[i];
        setDownloadProgress(`Fetching ${i + 1}/${fileList.length}...`);
        
        try {
          // 1. Check local high-speed cache / IndexedDB first
          let blob: Blob | null = 
            (await getStoredOriginalBlob(fileInfo.url)) || 
            (await getStoredOriginalBlob(fileInfo.name));

          // 2. If fsmedia:// cloud Firestore file, fetch and reassemble original binary chunks
          if (!blob && isFsMediaUrl(fileInfo.url)) {
            try {
              blob = await fetchFirestoreMediaBlob(fileInfo.url);
            } catch (fsErr) {
              console.warn(`Firestore media fetch failed for ${fileInfo.url}:`, fsErr);
            }
          }

          // 3. If not found in cache, fetch from remote URL or local uploads safely
          if (!blob && fileInfo.url && (fileInfo.url.startsWith('http://') || fileInfo.url.startsWith('https://') || fileInfo.url.startsWith('blob:') || fileInfo.url.startsWith('/'))) {
            try {
              const response = await fetch(fileInfo.url);
              if (response.ok) {
                blob = await response.blob();
              }
            } catch (netErr) {
              console.warn(`Fetch notice for file: ${fileInfo.url}`, netErr);
            }
          }
          
          if (blob) {
            let cleanName = fileInfo.name.replace(/[^a-zA-Z0-9.\-_]/g, '_');
            if (!cleanName.includes('.')) {
              cleanName += '.jpg';
            }
            zip.file(cleanName, blob);
            succeededCount++;
          } else if (fileInfo.url && fileInfo.url.startsWith('http')) {
            // Direct browser tab fallback
            window.open(fileInfo.url, '_blank');
          }
        } catch (err) {
          console.warn(`Notice processing file for ZIP: ${fileInfo.url}`, err);
          if (fileInfo.url && fileInfo.url.startsWith('http')) {
            window.open(fileInfo.url, '_blank');
          }
        }
      }

      if (succeededCount > 0) {
        setDownloadProgress('Creating ZIP...');
        const zipContent = await zip.generateAsync({ type: 'blob' });
        const cleanCustomerName = customerName.replace(/[^a-zA-Z0-9]/g, '_') || 'Customer';
        const zipName = `${cleanCustomerName}_Order_${orderId.slice(0, 8).toUpperCase()}_Photos.zip`;
        
        const link = document.createElement('a');
        link.href = URL.createObjectURL(zipContent);
        link.download = zipName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        setDownloadProgress('Completed!');
      } else {
        alert('Could not download any files in a ZIP. Opening them in separate browser tabs.');
        fileList.forEach(f => window.open(f.url, '_blank'));
      }
      
      setTimeout(() => {
        setDownloadingOrderId(null);
      }, 1000);
    } catch (err) {
      console.error('Error in bulk download:', err);
      alert('An error occurred during bulk zip generation. Opening files individually.');
      setDownloadingOrderId(null);
    }
  };

  // Product Auto Generation & Dynamic Calculations
  const handleTitleChange = (val: string) => {
    setPTitle(val);
    
    // Auto Generate Slug
    const generatedSlug = val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    setPSlug(generatedSlug);

    // Auto Generate SKU & SEO if not editing existing
    if (!editingProduct) {
      const acronym = val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
      const rand = Math.floor(100 + Math.random() * 900);
      setPSku(acronym ? `SKU-${acronym}-${rand}` : `SKU-PROD-${rand}`);
      setPMetaTitle(`${val} | Shiv Studio Store`);
      setPMetaDescription(`Buy high quality ${val} at Shiv Studio & Printers. Custom sizes, custom frames, and doorstep delivery available.`);
    }

    // Auto QR Code
    if (generatedSlug) {
      setPQrCode(`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(window.location.origin + '/store/' + generatedSlug)}`);
    }
  };

  // Validation
  const validateProductForm = (): boolean => {
    if (!pTitle.trim()) {
      alert('Error: Product Name is required. We have switched to the Basic Info tab.');
      setPDrawerTab('basic');
      return false;
    }
    if (!pCategory) {
      alert('Error: Product Category is required. We have switched to the Basic Info tab.');
      setPDrawerTab('basic');
      return false;
    }
    const activeVariantPrices = (pVariants || [])
      .filter((v) => v.status === 'Active' && Number(v.price) > 0)
      .map((v) => Number(v.discountPrice && v.discountPrice > 0 && v.discountPrice < v.price ? v.discountPrice : v.price));
    const hasValidVariantPricing = activeVariantPrices.length > 0;

    if ((pPrice === undefined || pPrice === null || Number(pPrice) <= 0) && !hasValidVariantPricing) {
      alert('Error: Selling Price is required and must be greater than zero. We have switched to the Pricing & Inventory tab.');
      setPDrawerTab('pricing');
      return false;
    }
    if (pStock === undefined || pStock === null || Number(pStock) < 0) {
      alert('Error: Stock quantity must be 0 or more. We have switched to the Pricing & Inventory tab.');
      setPDrawerTab('pricing');
      return false;
    }
    if (!pImage) {
      const fallbackUrl = pImages && pImages.length > 0 ? pImages[0] : '';
      setPImage(fallbackUrl);
    }
    return true;
  };

  // Main Save Action
  const saveProductAction = async (andAddAnother: boolean) => {
    if (!validateProductForm()) return;
    setIsSavingProduct(true);

    try {
      const prodId = editingProduct ? editingProduct.id : `prod_${Math.floor(Math.random() * 100000)}`;
      const defaultImg = pImages && pImages.length > 0 ? pImages[0] : '';

      const activeVariantPrices = (pVariants || [])
        .filter((v) => v.status === 'Active' && Number(v.price) > 0)
        .map((v) => Number(v.discountPrice && v.discountPrice > 0 && v.discountPrice < v.price ? v.discountPrice : v.price));
      const effectiveBasePrice = Number(pPrice) > 0
        ? Number(pPrice)
        : (activeVariantPrices.length > 0 ? Math.min(...activeVariantPrices) : 0);

      const calcDiscountPercent = effectiveBasePrice > 0 ? Math.round((Number(pDiscountPrice) / effectiveBasePrice) * 100) : 0;
      const calcFinalPrice = effectiveBasePrice - Number(pDiscountPrice);

      const prodData: ProductItem = {
        id: prodId,
        title: pTitle,
        category: pCategory,
        price: effectiveBasePrice,
        discountPrice: pDiscountPrice ? Number(pDiscountPrice) : undefined,
        image: pImage || defaultImg,
        images: pImages.length > 0 ? pImages : [pImage || defaultImg],
        stock: Number(pStock),
        description: pDescription,
        rating: editingProduct ? editingProduct.rating : 5.0,
        reviewsCount: editingProduct ? editingProduct.reviewsCount : 1,

        // New e-commerce fields
        userId: currentUser?.uid || '', // User isolation!
        sku: pSku || `SKU-PROD-${prodId}`,
        barcode: pBarcode || '',
        qrCode: pQrCode || '',
        brand: pBrand || '',
        status: pStatus,
        costPrice: Number(pCostPrice),
        discountPercent: calcDiscountPercent,
        gstPercent: Number(pGstPercent),
        enableGst: pEnableGst,
        gstIncludedInPrice: pGstIncludedInPrice,
        enableShipping: pEnableShipping,
        hsnCode: pHsnCode,
        finalPrice: calcFinalPrice,
        minStockAlert: Number(pMinStock),
        unit: pUnit,
        trackInventory: pTrackInventory,
        shortDescription: pShortDescription,
        specifications: {
          material: pSpecMaterial,
          size: pSpecSize,
          weight: pSpecWeight,
          color: pSpecColor,
          finish: pSpecFinish,
          warranty: pSpecWarranty,
          powerSource: pSpecPowerSource,
          customFields: pCustomSpecs
        },
        variants: pVariants,
        enableVariants: (pVariants && pVariants.length > 0),
        customization: {
          customerPhotoRequired: pCustPhotoRequired,
          customerNamePrinting: pCustNamePrinting,
          customText: pCustText,
          datePrinting: pCustDatePrinting,
          uploadDesignFile: pCustUploadDesign
        },
        delivery: {
          deliveryTime: pDeliveryTime,
          shippingWeight: Number(pShippingWeight),
          shippingCharge: Number(pShippingCharge),
          freeShipping: pFreeShipping
        },
        seo: {
          metaTitle: pMetaTitle,
          metaDescription: pMetaDescription,
          urlSlug: pSlug
        },
        labels: {
          featured: pLabelFeatured,
          bestSeller: pLabelBestSeller,
          trending: pLabelTrending,
          newArrival: pLabelNewArrival,
          hotDeal: pLabelHotDeal,
          limitedStock: pLabelLimitedStock
        }
      };

      // 1. Process images and clean document concurrently in parallel
      const galleryList = pImages.length > 0 ? pImages : (pImage ? [pImage] : []);
      const [, cleanDoc] = await Promise.all([
        saveProductImages(prodId, galleryList, pTitle),
        prepareCleanProductDoc(prodData, prodId)
      ]);

      // 2. Save clean document to Firestore
      await setDoc(doc(db, 'products', prodId), cleanDoc);
      
      if (andAddAnother) {
        alert(`Product "${pTitle}" saved successfully!`);
        openAddProductModal(); // Resets for another add
      } else {
        setShowProductModal(false);
        setEditingProduct(null);
        alert('Product saved successfully.');
      }
      
      fetchDashboardData();
    } catch (err) {
      console.error(err);
      reportPermissionError(err, OperationType.WRITE, 'products');
      alert('Error saving product: ' + (err as any).message);
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveProductAction(false);
  };

  const handleSaveProductAndAddAnother = async () => {
    await saveProductAction(true);
  };

  const openAddProductModal = () => {
    setEditingProduct(null);
    setPTitle('');
    setPCategory('Photo Frame');
    setPPrice(0);
    setPDiscountPrice(0);
    setPStock(10);
    setPDescription('');
    setPImage('');
    setPImages([]);

    // Reset extended fields
    const randomId = Math.floor(1000 + Math.random() * 9000);
    setPSku(`SKU-PROD-${randomId}`);
    setPBarcode(`890${Math.floor(1000000000 + Math.random() * 9000000000)}`);
    setPQrCode('');
    setPBrand('');
    setPStatus('Active');
    setPCostPrice(0);
    setPGstPercent(18);
    setPEnableGst(true);
    setPEnableShipping(true);
    setPHsnCode('');
    setPMinStock(5);
    setPUnit('Piece');
    setPTrackInventory(true);
    setPShortDescription('');
    
    setPSpecMaterial('');
    setPSpecSize('');
    setPSpecWeight('');
    setPSicolor('');
    setPSpecFinish('');
    setPSpecWarranty('');
    setPSpecPowerSource('');
    setPCustomSpecs([]);
    setPVariants([]);
    setNewVarName('');
    setNewVarSku('');
    setNewVarPrice('');
    setNewVarDiscountPrice('');
    setNewVarStock('10');
    setPreviewSelectedVariantId('');

    setPCustPhotoRequired(false);
    setPCustNamePrinting(false);
    setPCustText(false);
    setPCustDatePrinting(false);
    setPCustUploadDesign(false);

    setPDrawerTab('basic'); // Modal active tab
    setPDeliveryTime('1 Day');
    setPShippingWeight(0);
    setPShippingCharge(0);
    setPFreeShipping(true);

    setPMetaTitle('');
    setPMetaDescription('');
    setPSlug('');

    setPLabelFeatured(false);
    setPLabelBestSeller(false);
    setPLabelTrending(false);
    setPLabelNewArrival(false);
    setPLabelHotDeal(false);
    setPLabelLimitedStock(false);

    setShowProductModal(true);
  };

  const handleDuplicateProduct = (p: ProductItem) => {
    setEditingProduct(null); // Save as a new copy
    setPTitle(`${p.title} (Copy)`);
    setPCategory(p.category);
    setPPrice(p.price);
    setPDiscountPrice(p.discountPrice || 0);
    setPStock(p.stock);
    setPDescription(p.description);
    setPImage(p.image);
    setPImages(p.images || (p.image ? [p.image] : []));

    // Populate copy
    const acronym = p.title.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    const rand = Math.floor(100 + Math.random() * 900);
    setPSku(`SKU-${acronym}-${rand}-COPY`);
    setPBarcode(`890${Math.floor(1000000000 + Math.random() * 9000000000)}`);
    
    const slugCopy = (p.seo?.urlSlug || p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')) + '-copy';
    setPSlug(slugCopy);
    setPQrCode(`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(window.location.origin + '/store/' + slugCopy)}`);
    
    setPBrand(p.brand || '');
    setPStatus(p.status || 'Active');
    setPCostPrice(p.costPrice || 0);
    setPGstPercent(p.gstPercent || 18);
    setPEnableGst(p.enableGst !== false);
    setPEnableShipping(p.enableShipping !== false);
    setPHsnCode(p.hsnCode || '');
    setPMinStock(p.minStockAlert || 5);
    setPUnit(p.unit || 'Piece');
    setPTrackInventory(p.trackInventory !== false);
    setPShortDescription(p.shortDescription || '');

    // Specifications
    setPSpecMaterial(p.specifications?.material || '');
    setPSpecSize(p.specifications?.size || '');
    setPSpecWeight(p.specifications?.weight || '');
    setPSicolor(p.specifications?.color || '');
    setPSpecFinish(p.specifications?.finish || '');
    setPSpecWarranty(p.specifications?.warranty || '');
    setPSpecPowerSource(p.specifications?.powerSource || '');
    setPCustomSpecs(p.specifications?.customFields || []);

    // Variants
    setPVariants(p.variants || []);
    setNewVarName('');
    setNewVarSku('');
    setNewVarPrice('');
    setNewVarDiscountPrice('');
    setNewVarStock('10');
    setPreviewSelectedVariantId(p.variants?.[0]?.id || '');

    // Customization
    setPCustPhotoRequired(p.customization?.customerPhotoRequired || false);
    setPCustNamePrinting(p.customization?.customerNamePrinting || false);
    setPCustText(p.customization?.customText || false);
    setPCustDatePrinting(p.customization?.datePrinting || false);
    setPCustUploadDesign(p.customization?.uploadDesignFile || false);

    // Delivery
    setPDeliveryTime(p.delivery?.deliveryTime || '1 Day');
    setPShippingWeight(p.delivery?.shippingWeight || 0);
    setPShippingCharge(p.delivery?.shippingCharge || 0);
    setPFreeShipping(p.delivery?.freeShipping !== false);

    // SEO
    setPMetaTitle(`${p.title} (Copy) | Shiv Studio Store`);
    setPMetaDescription(p.seo?.metaDescription || '');

    // Labels
    setPLabelFeatured(p.labels?.featured || false);
    setPLabelBestSeller(p.labels?.bestSeller || false);
    setPLabelTrending(p.labels?.trending || false);
    setPLabelNewArrival(p.labels?.newArrival || false);
    setPLabelHotDeal(p.labels?.hotDeal || false);
    setPLabelLimitedStock(p.labels?.limitedStock || false);

    setPDrawerTab('basic');
    setShowProductModal(true);
    alert(`Cloned product settings from "${p.title}". Please review details and save.`);
  };

  const handleDeleteProduct = async (prodId: string) => {
    triggerConfirm(
      'Confirm Product Deletion',
      'Are you sure you want to permanently delete this product from your store catalog?',
      async () => {
        try {
          await deleteDoc(doc(db, 'products', prodId));
          alert('Product deleted successfully.');
          fetchDashboardData();
        } catch (err) {
          console.error(err);
          reportPermissionError(err, OperationType.DELETE, `products/${prodId}`);
        }
      }
    );
  };

  // Service CRUD Save
  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingService) return;
    if (!sTitle.trim()) {
      alert('Service title is required.');
      return;
    }

    setIsSavingService(true);
    try {
      const rawServId = editingService ? editingService.id : `serv_${Date.now()}`;
      const servId = /^[a-zA-Z0-9_-]+$/.test(rawServId)
        ? rawServId.slice(0, 128)
        : `serv_${rawServId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)}`;

      const generatedSlug =
        (sSlug || sTitle)
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')
          .slice(0, 160) || servId;

      const deliverablesList = sDeliverablesText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 40);

      let resolvedImage = (sImage || '').trim();
      if (resolvedImage.startsWith('blob:') || resolvedImage.startsWith('file:')) {
        throw new Error('Selected image uses a temporary browser link. Please re-upload the image file.');
      }
      if (resolvedImage.startsWith('data:')) {
        resolvedImage = await uploadBase64ToStorage(resolvedImage, 'services');
      }
      if (!resolvedImage) {
        resolvedImage = getImageForSlugOrCategory(sTitle || sCategory);
      }
      if (resolvedImage.length > 2048) {
        throw new Error('Service image URL exceeds 2048 characters.');
      }

      const safePrice = Number.isFinite(Number(sPrice)) ? Math.max(0, Number(sPrice)) : 0;

      const servData: ServiceItem = {
        id: servId,
        slug: generatedSlug,
        title: sTitle.trim().slice(0, 200),
        category: (sCategory || 'Photography').trim().slice(0, 80) as ServiceItem['category'],
        shortDescription: sShortDescription.trim().slice(0, 600),
        description: sDescription.trim().slice(0, 8000),
        price: safePrice,
        startingPrice: safePrice,
        image: resolvedImage,
        coverImage: resolvedImage,
        gallery: Array.isArray(editingService?.gallery) ? editingService.gallery.slice(0, 40) : [],
        deliverables: deliverablesList,
        isPublished: Boolean(sIsPublished),
        enableGst: Boolean(sEnableGst),
        gstPercent: Number.isFinite(Number(sGstPercent)) ? Number(sGstPercent) : 18,
        gstIncludedInPrice: Boolean(sGstIncludedInPrice)
      };

      await setDoc(doc(db, 'services', servId), servData);
      setShowServiceModal(false);
      setEditingService(null);
      fetchDashboardData();
    } catch (err: any) {
      console.error('Error saving service:', err);
      reportPermissionError(err, OperationType.WRITE, 'services');
      alert(`Failed to save service: ${err?.message || err?.code || 'Check permissions and fields.'}`);
    } finally {
      setIsSavingService(false);
    }
  };

  const handleDeleteService = async (servId: string) => {
    triggerConfirm(
      'Remove Service Category',
      'Are you sure you want to permanently remove this service from the listings?',
      async () => {
        try {
          await deleteDoc(doc(db, 'services', servId));
          fetchDashboardData();
        } catch (err) {
          console.error(err);
          reportPermissionError(err, OperationType.DELETE, `services/${servId}`);
        }
      }
    );
  };

  // Gallery CRUD Save
  const handleSaveGallery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingGallery) return;
    if (!gTitle.trim()) {
      alert('Photo title is required.');
      return;
    }

    setIsSavingGallery(true);
    try {
      const rawGId = editingGallery ? editingGallery.id : `gal_${Date.now()}`;
      const gId = /^[a-zA-Z0-9_-]+$/.test(rawGId)
        ? rawGId.slice(0, 128)
        : `gal_${rawGId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)}`;

      let resolvedImageUrl = (gImageUrl || '').trim();
      if (resolvedImageUrl.startsWith('blob:') || resolvedImageUrl.startsWith('file:')) {
        throw new Error('Selected photo uses a temporary browser link. Please upload the image file.');
      }
      if (resolvedImageUrl.startsWith('data:')) {
        resolvedImageUrl = await uploadBase64ToStorage(resolvedImageUrl, 'gallery');
      }
      if (!resolvedImageUrl) {
        resolvedImageUrl = getImageForSlugOrCategory(gCategory);
      }
      if (resolvedImageUrl.length > 2048) {
        throw new Error('Portfolio image URL exceeds 2048 characters.');
      }

      const now = new Date().toISOString();
      const safeCreatedAt =
        typeof editingGallery?.createdAt === 'string' && editingGallery.createdAt.trim()
          ? editingGallery.createdAt.trim().slice(0, 64)
          : now;

      const gData: GalleryItem = {
        id: gId,
        title: gTitle.trim().slice(0, 200),
        category: (gCategory || 'Wedding').trim().slice(0, 80) as GalleryItem['category'],
        imageUrl: resolvedImageUrl,
        mediaType: 'photo',
        isFeatured: Boolean(gIsFeatured),
        createdAt: safeCreatedAt
      };

      await setDoc(doc(db, 'gallery', gId), gData);
      setShowGalleryModal(false);
      setEditingGallery(null);
      fetchDashboardData();
    } catch (err: any) {
      console.error('Error saving gallery item:', err);
      reportPermissionError(err, OperationType.WRITE, 'gallery');
      alert(`Failed to save portfolio photo: ${err?.message || err?.code || 'Check permissions and image URL.'}`);
    } finally {
      setIsSavingGallery(false);
    }
  };

  const handleDeleteGallery = async (gId: string) => {
    triggerConfirm(
      'Remove Showcase Image',
      'Are you sure you want to permanently remove this photo from the showcase gallery?',
      async () => {
        try {
          await deleteDoc(doc(db, 'gallery', gId));
          alert('Showcase image removed successfully.');
          fetchDashboardData();
        } catch (err) {
          console.error(err);
          reportPermissionError(err, OperationType.DELETE, `gallery/${gId}`);
        }
      }
    );
  };

  // Offer CRUD Save
  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingOffer(true);
    try {
      const offerId = editingOffer ? editingOffer.id : `off_${Math.floor(Math.random() * 100000)}`;
      const offerData: OfferItem = {
        id: offerId,
        title: oTitle,
        description: oDescription,
        code: oCode.toUpperCase().replace(/\s+/g, ''),
        discountPercent: Number(oDiscountPercent),
        image: oImage || STUDIO_IMAGES.luxuryAlbumFrame
      };

      await setDoc(doc(db, 'offers', offerId), offerData);
      setShowOfferModal(false);
      setEditingOffer(null);
      fetchDashboardData();
    } catch (err) {
      console.error(err);
      reportPermissionError(err, OperationType.WRITE, 'offers');
    } finally {
      setIsSavingOffer(false);
    }
  };

  const handleDeleteOffer = async (offId: string) => {
    triggerConfirm(
      'Delete Promotional Coupon',
      'Are you sure you want to permanently delete this discount coupon and campaign?',
      async () => {
        try {
          await deleteDoc(doc(db, 'offers', offId));
          fetchDashboardData();
        } catch (err) {
          console.error(err);
          reportPermissionError(err, OperationType.DELETE, `offers/${offId}`);
        }
      }
    );
  };

  // Review CRUD / Response Save
  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingReview(true);
    try {
      const revId = editingReview ? editingReview.id : `rev_${Math.floor(Math.random() * 100000)}`;
      const revData: ReviewItem = {
        id: revId,
        customerId: editingReview ? editingReview.customerId : 'admin_direct',
        customerName: rCustomerName || 'Anonymous Client',
        rating: Number(rRating),
        comment: rComment,
        serviceCategory: rServiceCategory || 'Wedding Photography',
        ...(rReply.trim() ? { reply: rReply.trim() } : {}),
        isPublished: rIsPublished,
        date: editingReview ? editingReview.date : new Date().toISOString().split('T')[0]
      };

      await setDoc(doc(db, 'reviews', revId), revData);
      setShowReviewModal(false);
      setEditingReview(null);
      fetchDashboardData();
    } catch (err) {
      console.error(err);
      reportPermissionError(err, OperationType.WRITE, 'reviews');
    } finally {
      setIsSavingReview(false);
    }
  };

  const handleDeleteReview = async (revId: string) => {
    triggerConfirm(
      'Delete Client Review',
      'Are you sure you want to permanently delete this customer feedback and testimonial from the website?',
      async () => {
        try {
          await deleteDoc(doc(db, 'reviews', revId));
          fetchDashboardData();
        } catch (err) {
          console.error(err);
          reportPermissionError(err, OperationType.DELETE, `reviews/${revId}`);
        }
      }
    );
  };

  // Blog CRUD Handlers
  const handleSaveBlog = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingBlog(true);
    try {
      const blogId = editingBlog ? editingBlog.id : `blog_${Date.now()}`;
      const blogData = {
        id: blogId,
        title: bTitle,
        excerpt: bExcerpt,
        content: bContent,
        category: bCategory,
        image: bImage || STUDIO_IMAGES.studioPortrait,
        author: bAuthor || 'SHIV STUDIO Team',
        date: editingBlog ? editingBlog.date : new Date().toISOString().split('T')[0]
      };
      await setDoc(doc(db, 'blogs', blogId), blogData);
      setShowBlogModal(false);
      setEditingBlog(null);
      alert('Blog article saved successfully!');
      fetchDashboardData();
    } catch (err) {
      console.error(err);
      reportPermissionError(err, OperationType.WRITE, 'blogs');
      alert('Failed to save blog article.');
    } finally {
      setIsSavingBlog(false);
    }
  };

  const handleDeleteBlog = async (blogId: string) => {
    triggerConfirm(
      'Delete Blog Post',
      'Are you sure you want to permanently delete this blog article?',
      async () => {
        try {
          await deleteDoc(doc(db, 'blogs', blogId));
          alert('Blog article deleted successfully.');
          fetchDashboardData();
        } catch (err) {
          console.error(err);
          reportPermissionError(err, OperationType.DELETE, `blogs/${blogId}`);
          alert('Failed to delete blog.');
        }
      }
    );
  };

  const handleOpenBlogModal = (b?: BlogItem) => {
    if (b) {
      setEditingBlog(b);
      setBTitle(b.title);
      setBCategory(b.category);
      setBExcerpt(b.excerpt);
      setBContent(b.content);
      setBImage(b.image);
      setBAuthor(b.author);
    } else {
      setEditingBlog(null);
      setBTitle('');
      setBCategory('Photography');
      setBExcerpt('');
      setBContent('');
      setBImage('');
      setBAuthor('Shiv Studio Team');
    }
    setShowBlogModal(true);
  };

  // Expense Submit
  const handleAddExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const expId = `exp_${Math.floor(Math.random() * 100000)}`;
      const newExp: Expense = {
        id: expId,
        category: expCategory,
        amount: Number(expAmount),
        description: expDesc,
        date: new Date().toISOString().split('T')[0],
        createdAt: new Date().toISOString()
      };

      await setDoc(doc(db, 'expenses', expId), newExp);
      setExpAmount(0);
      setExpDesc('');
      alert('Expense recorded.');
      fetchDashboardData();
    } catch (err) {
      console.error(err);
      reportPermissionError(err, OperationType.CREATE, 'expenses');
    }
  };

  // Customer Management - Change Roles
  const handleUpdateUserRole = async (uid: string, role: UserProfile['role']) => {
    try {
      await updateDoc(doc(db, 'users', uid), { role });
      alert(`User role successfully changed to: ${role}`);
      fetchDashboardData();
    } catch (err) {
      console.error(err);
      reportPermissionError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  // Inquiry management
  const handleUpdateInquiryStatus = async (inqId: string, status: string) => {
    try {
      await updateDoc(doc(db, 'inquiries', inqId), {
        status,
        updatedAt: new Date().toISOString()
      });
      setInquiries((prev) => prev.map((item) => (item.id === inqId ? { ...item, status } : item)));
    } catch (err) {
      console.error(err);
      reportPermissionError(err, OperationType.UPDATE, `inquiries/${inqId}`);
    }
  };

  const handleDeleteInquiry = async (inqId: string) => {
    triggerConfirm(
      'Delete Customer Inquiry',
      'Are you sure you want to permanently delete this customer inquiry from the inbox?',
      async () => {
        try {
          await deleteDoc(doc(db, 'inquiries', inqId));
          fetchDashboardData();
        } catch (err) {
          console.error(err);
          reportPermissionError(err, OperationType.DELETE, `inquiries/${inqId}`);
        }
      }
    );
  };

  // Quick actions to fill form variables for edit
  const startEditProduct = (p: ProductItem) => {
    setEditingProduct(p);
    setPTitle(p.title || p.name || '');
    setPCategory(p.category);
    setPPrice(p.price);
    setPDiscountPrice(p.discountPrice || p.discount || 0);
    setPStock(p.stock);
    setPDescription(p.description);
    const mainImg = p.image || p.thumbnailUrl || p.coverImageUrl || '';
    setPImage(mainImg);

    // Initial gallery state
    const initialImgs = p.images && p.images.length > 0 ? p.images : (mainImg ? [mainImg] : []);
    setPImages(initialImgs);

    // Fetch images from product_images collection
    getProductImages(p.id).then(galleryImgs => {
      if (galleryImgs && galleryImgs.length > 0) {
        setPImages(galleryImgs);
      }
    }).catch(err => console.error('Error fetching product_images on edit:', err));

    // Populate extended fields
    setPSku(p.sku || '');
    setPBarcode(p.barcode || '');
    setPQrCode(p.qrCode || '');
    setPBrand(p.brand || '');
    setPStatus(p.status || 'Active');
    setPCostPrice(p.costPrice || 0);
    setPGstPercent(p.gstPercent || 18);
    setPEnableGst(p.enableGst !== false);
    setPGstIncludedInPrice(p.gstIncludedInPrice !== false);
    setPEnableShipping(p.enableShipping !== false);
    setPHsnCode(p.hsnCode || '');
    setPMinStock(p.minStockAlert || 5);
    setPUnit(p.unit || 'Piece');
    setPTrackInventory(p.trackInventory !== false);
    setPShortDescription(p.shortDescription || '');

    // Specifications
    setPSpecMaterial(p.specifications?.material || '');
    setPSpecSize(p.specifications?.size || '');
    setPSpecWeight(p.specifications?.weight || '');
    setPSicolor(p.specifications?.color || '');
    setPSpecFinish(p.specifications?.finish || '');
    setPSpecWarranty(p.specifications?.warranty || '');
    setPSpecPowerSource(p.specifications?.powerSource || '');
    setPCustomSpecs(p.specifications?.customFields || []);

    // Variants
    setPVariants(p.variants || []);
    setNewVarName('');
    setNewVarSku('');
    setNewVarPrice('');
    setNewVarDiscountPrice('');
    setNewVarStock('10');
    setPreviewSelectedVariantId(p.variants?.[0]?.id || '');

    // Customization
    setPCustPhotoRequired(p.customization?.customerPhotoRequired || false);
    setPCustNamePrinting(p.customization?.customerNamePrinting || false);
    setPCustText(p.customization?.customText || false);
    setPCustDatePrinting(p.customization?.datePrinting || false);
    setPCustUploadDesign(p.customization?.uploadDesignFile || false);

    // Delivery
    setPDeliveryTime(p.delivery?.deliveryTime || '1 Day');
    setPShippingWeight(p.delivery?.shippingWeight || 0);
    setPShippingCharge(p.delivery?.shippingCharge || 0);
    setPFreeShipping(p.delivery?.freeShipping !== false);

    // SEO
    setPMetaTitle(p.seo?.metaTitle || '');
    setPMetaDescription(p.seo?.metaDescription || '');
    setPSlug(p.seo?.urlSlug || '');

    // Labels
    setPLabelFeatured(p.labels?.featured || false);
    setPLabelBestSeller(p.labels?.bestSeller || false);
    setPLabelTrending(p.labels?.trending || false);
    setPLabelNewArrival(p.labels?.newArrival || false);
    setPLabelHotDeal(p.labels?.hotDeal || false);
    setPLabelLimitedStock(p.labels?.limitedStock || false);

    setPDrawerTab('basic'); // Reset active tab in modal
    setShowProductModal(true);
  };

  const startEditService = (s: ServiceItem) => {
    setEditingService(s);
    setSTitle(s.title);
    setSSlug(s.slug || '');
    setSCategory(s.category);
    setSPrice(s.startingPrice ?? s.price);
    setSShortDescription(s.shortDescription || '');
    setSDescription(s.description);
    setSDeliverablesText(Array.isArray(s.deliverables) ? s.deliverables.join('\n') : '');
    setSImage(s.coverImage || s.image);
    setSIsPublished(s.isPublished !== false);
    setSEnableGst(s.enableGst !== false);
    setSGstPercent(s.gstPercent !== undefined ? s.gstPercent : 18);
    setSGstIncludedInPrice(s.gstIncludedInPrice !== false);
    setShowServiceModal(true);
  };

  const startEditGallery = (g: GalleryItem) => {
    setEditingGallery(g);
    setGTitle(g.title);
    setGCategory(g.category);
    setGImageUrl(g.imageUrl);
    setGIsFeatured(!!g.isFeatured);
    setShowGalleryModal(true);
  };

  const startEditOffer = (o: OfferItem) => {
    setEditingOffer(o);
    setOTitle(o.title);
    setODescription(o.description);
    setOCode(o.code);
    setODiscountPercent(o.discountPercent);
    setOImage(o.image);
    setShowOfferModal(true);
  };

  const startEditReview = (r: ReviewItem) => {
    setEditingReview(r);
    setRCustomerName(r.customerName);
    setRRating(r.rating);
    setRComment(r.comment);
    setRReply(r.reply || '');
    setRServiceCategory(r.serviceCategory || 'Wedding Photography');
    setRIsPublished(r.isPublished !== false);
    setShowReviewModal(true);
  };

  const openAddReviewModal = () => {
    setEditingReview(null);
    setRCustomerName('');
    setRRating(5);
    setRComment('');
    setRReply('');
    setRServiceCategory('Wedding Photography');
    setRIsPublished(true);
    setShowReviewModal(true);
  };

  // Sidebar dynamic menu definition
  const menuItems = [
    { key: 'analytics', label: 'Analytics Panel', icon: TrendingUp },
    { key: 'bookings', label: 'Shoot Bookings', icon: CalendarDays },
    { key: 'inquiries', label: 'Client Enquiries', icon: Inbox },
    { key: 'packages', label: 'Packages & Pricing', icon: Package },
    { key: 'services', label: 'Services Catalog', icon: Camera },
    { key: 'gallery', label: 'Portfolio Showcase', icon: ImageIcon },
    ...(ENABLE_VIDEO_MANAGEMENT ? [{ key: 'videos', label: 'Video Studio Vault', icon: Film }] : []),
    { key: 'products', label: 'Frames & Gifts Store', icon: ShoppingBag },
    { key: 'orders', label: 'Print Job Pipeline', icon: Sliders },
    { key: 'wedding-cards', label: 'Wedding Cards', icon: Layers },
    { key: 'reviews', label: 'Testimonials & Reviews', icon: MessageSquare },
    { key: 'website', label: 'Website, SEO & IG', icon: Globe },
    { key: 'blogs', label: 'Journal Articles', icon: FileText },
    { key: 'offers', label: 'Coupons & Deals', icon: Tag },
    { key: 'offer-banners', label: 'Offer Banners', icon: Gift },
    { key: 'expenses', label: 'Expense Ledger', icon: DollarSign },
    { key: 'customers', label: 'Customer Database', icon: Users },
    { key: 'profile', label: 'Admin Profile', icon: UserCheck }
  ];

  return (
    <div className="bg-[#111111] min-h-screen text-white py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-8">
        
        {/* Banner Title Header */}
        <div className="border-b border-white/10 pb-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-white tracking-tight flex items-center gap-2">
              <TrendingUp className="h-7 w-7 text-[#D4AF37]" />
              <span>{settings.studioName || 'SHIV STUDIO'} Studio Hub</span>
            </h1>
            <p className="text-xxs sm:text-xs text-neutral-400 mt-1">
              Manage photography packages, enquiries, bookings, gallery showcase, e-store products, SEO, and studio operations.
            </p>
          </div>
          
          <div className="flex items-center gap-2.5">
            <button 
              type="button"
              onClick={fetchDashboardData}
              className="px-4 py-2 bg-[#1A1A1A] border border-white/15 hover:border-[#D4AF37]/40 hover:text-[#D4AF37] transition-all rounded-xl text-xxs font-mono font-bold uppercase tracking-wider whitespace-nowrap shrink-0"
            >
              Sync Fresh Data
            </button>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/login');
              }}
              className="px-4 py-2 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 rounded-xl text-xxs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        {/* Layout Grid: Sidebar Navigation + Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          
          {/* Dashboard Left Sidebar */}
          <div className="lg:col-span-1 space-y-2 bg-slate-900 border border-slate-850 p-4 rounded-3xl h-fit">
            <h3 className="text-xxs uppercase tracking-wider font-mono font-bold text-slate-500 px-3 mb-3">Control Modules</h3>
            <div className="flex flex-row overflow-x-auto lg:flex-col gap-1.5 pb-2 lg:pb-0 scrollbar-none">
              {menuItems.map((item) => {
                const Icon = item.icon;
                const isSelected = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => setActiveTab(item.key as any)}
                    className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-xxs sm:text-xs font-semibold whitespace-nowrap tracking-wide uppercase font-mono transition-all duration-150 ${
                      isSelected 
                        ? 'bg-amber-400 text-slate-950 font-extrabold shadow-lg shadow-amber-400/10' 
                        : 'bg-transparent text-slate-400 hover:text-white hover:bg-slate-850'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dashboard Workspace Column */}
          <div className="lg:col-span-3 space-y-6">
            
            {/* 1. ANALYTICS & RECENT ACTIVITIES TAB */}
            {activeTab === 'analytics' && (
              <div className="space-y-8 animate-fade-in">
                
                {/* Highlights Card Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-slate-400">
                  <div className="bg-[#1A1A1A] border border-white/10 p-5 rounded-2xl space-y-2">
                    <p className="text-xxs uppercase font-mono font-semibold tracking-wider text-neutral-400">Total Enquiries</p>
                    <h4 className="text-lg sm:text-2xl font-bold text-white">{inquiries.length}</h4>
                    <span className="text-[#D4AF37] text-xxs font-mono font-bold">{newInquiriesCount} New Awaiting Reply</span>
                  </div>

                  <div className="bg-[#1A1A1A] border border-white/10 p-5 rounded-2xl space-y-2">
                    <p className="text-xxs uppercase font-mono font-semibold tracking-wider text-neutral-400">Shoot Bookings</p>
                    <h4 className="text-lg sm:text-2xl font-bold text-emerald-400">{bookings.length}</h4>
                    <span className="text-emerald-400 text-xxs font-mono font-bold">{confirmedBookingsCount} Confirmed • {completedBookingsCount} Done</span>
                  </div>

                  <div className="bg-[#1A1A1A] border border-white/10 p-5 rounded-2xl space-y-2">
                    <p className="text-xxs uppercase font-mono font-semibold tracking-wider text-neutral-400">Gross Store Sales</p>
                    <h4 className="text-lg sm:text-2xl font-bold text-white">₹{totalSales.toLocaleString('en-IN')}</h4>
                    <span className="text-neutral-400 text-xxs font-mono font-bold">{pendingOrders} Pending • {completedOrders} Delivered</span>
                  </div>

                  <div className="bg-[#1A1A1A] border border-white/10 p-5 rounded-2xl space-y-2">
                    <p className="text-xxs uppercase font-mono font-semibold tracking-wider text-neutral-400">Net Operating Profit</p>
                    <h4 className="text-lg sm:text-2xl font-bold text-[#D4AF37]">₹{netProfit.toLocaleString('en-IN')}</h4>
                    <span className="text-rose-400 text-xxs font-mono font-bold">Expenses: ₹{totalExpenses.toLocaleString('en-IN')}</span>
                  </div>
                </div>

                {/* Quick Summary bento row */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-sans">
                  <div className="p-5 bg-[#1A1A1A] border border-white/10 rounded-2xl space-y-1">
                    <span className="text-neutral-400">Confirmed Shoot Bookings</span>
                    <h5 className="text-2xl font-bold text-white">{confirmedBookingsCount}</h5>
                  </div>
                  <div className="p-5 bg-[#1A1A1A] border border-white/10 rounded-2xl space-y-1">
                    <span className="text-neutral-400">Portfolio Photos</span>
                    <h5 className="text-2xl font-bold text-white">{gallery.length} Items</h5>
                  </div>
                  <div className="p-5 bg-[#1A1A1A] border border-white/10 rounded-2xl space-y-1">
                    <span className="text-neutral-400">E-Store Catalog</span>
                    <h5 className="text-2xl font-bold text-white">{products.length} Products</h5>
                  </div>
                </div>

                {/* Recent Enquiries & Shoot Bookings Stream */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-[#1A1A1A] border border-white/10 p-6 rounded-3xl space-y-4">
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <h3 className="text-xs uppercase font-mono font-bold text-[#D4AF37] tracking-wider">Recent Enquiries</h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('inquiries')}
                        className="text-xxs font-mono text-neutral-400 hover:text-white"
                      >
                        View All →
                      </button>
                    </div>
                    <div className="space-y-3 max-h-80 overflow-y-auto text-xxs sm:text-xs">
                      {inquiries.length === 0 ? (
                        <p className="text-neutral-500 py-4 font-mono">No enquiries submitted yet.</p>
                      ) : (
                        inquiries.slice(0, 5).map((inq, i) => (
                          <div key={inq.id || i} className="flex justify-between gap-3 items-start border-b border-white/5 pb-3">
                            <div>
                              <p className="text-white font-semibold">{inq.fullName || inq.name || 'Guest'}</p>
                              <p className="text-neutral-400">{inq.service || inq.subject || 'General Enquiry'} • {inq.phone}</p>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] font-mono text-[10px] font-bold shrink-0">
                              {inq.status || 'New'}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="bg-[#1A1A1A] border border-white/10 p-6 rounded-3xl space-y-4">
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <h3 className="text-xs uppercase font-mono font-bold text-[#D4AF37] tracking-wider">Recent Bookings & Orders</h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('bookings')}
                        className="text-xxs font-mono text-neutral-400 hover:text-white"
                      >
                        Manage Bookings →
                      </button>
                    </div>
                    <div className="space-y-3 max-h-80 overflow-y-auto text-xxs sm:text-xs">
                      {bookings.slice(0, 3).map((bk, i) => (
                        <div key={bk.id || i} className="flex gap-3 items-start border-b border-white/5 pb-3">
                          <CalendarDays className="h-5 w-5 text-[#D4AF37] mt-0.5 shrink-0" />
                          <div>
                            <p className="text-white font-semibold">{bk.serviceTitle}</p>
                            <p className="text-neutral-400">{bk.customerName} • {bk.date} ({bk.status})</p>
                          </div>
                        </div>
                      ))}
                      {orders.slice(0, 3).map((or, i) => (
                        <div key={or.id || i} className="flex gap-3 items-start border-b border-white/5 pb-3">
                          <ShoppingBag className="h-5 w-5 text-emerald-400 mt-0.5 shrink-0" />
                          <div>
                            <p className="text-white font-semibold">Print Order #{or.id.slice(0, 6)}</p>
                            <p className="text-neutral-400">{or.customerName} • ₹{or.total.toLocaleString('en-IN')} ({or.status})</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* 2. WEBSITE SETTINGS MANAGEMENT */}
            {activeTab === 'website' && (
              <div className="bg-slate-900 border border-slate-850 p-4 sm:p-6 md:p-8 rounded-3xl space-y-6 animate-fade-in">
                <div className="border-b border-slate-850 pb-3">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-white">Shiv Studio Dynamic Web Configurator</h3>
                  <p className="text-xxs text-slate-400 mt-1">Changes made here are persisted in Firebase Firestore settings collection and reflect instantly on live site.</p>
                </div>

                <form onSubmit={handleSaveSettings} className="space-y-6 text-xs">
                  
                  {/* General settings */}
                  <div className="space-y-4">
                    <h4 className="text-xxs uppercase tracking-wider font-mono font-bold text-amber-500">Basic Info</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Studio Brand Name</label>
                        <input 
                          type="text"
                          required
                          value={settings.studioName}
                          onChange={e => setSettings({...settings, studioName: e.target.value})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Primary WhatsApp / Mobile Link</label>
                        <input 
                          type="text"
                          required
                          value={settings.whatsappNumber}
                          onChange={e => setSettings({...settings, whatsappNumber: e.target.value})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Helpline Contact Line Numbers</label>
                        <input 
                          type="text"
                          required
                          value={settings.phone}
                          onChange={e => setSettings({...settings, phone: e.target.value})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Official Business Mail Address</label>
                        <input 
                          type="email"
                          required
                          value={settings.email}
                          onChange={e => setSettings({...settings, email: e.target.value})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">Physical Showroom / Workshop Address</label>
                      <input 
                        type="text"
                        required
                        value={settings.address}
                        onChange={e => setSettings({...settings, address: e.target.value})}
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">GSTIN Registration Certificate Number</label>
                        <input 
                          type="text"
                          required
                          value={settings.gstNumber}
                          onChange={e => setSettings({...settings, gstNumber: e.target.value})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Business Standard Office Hours</label>
                        <input 
                          type="text"
                          required
                          value={settings.officeHours}
                          onChange={e => setSettings({...settings, officeHours: e.target.value})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Bank Details */}
                  <div className="space-y-4 pt-4 border-t border-slate-850">
                    <h4 className="text-xxs uppercase tracking-wider font-mono font-bold text-amber-500">Receipt Billing Bank Details & UPI Configuration</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Bank Name</label>
                        <input 
                          type="text"
                          value={settings.bankName}
                          onChange={e => setSettings({...settings, bankName: e.target.value})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Account Number</label>
                        <input 
                          type="text"
                          value={settings.bankAccount}
                          onChange={e => setSettings({...settings, bankAccount: e.target.value})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">IFSC Code</label>
                        <input 
                          type="text"
                          value={settings.bankIfsc}
                          onChange={e => setSettings({...settings, bankIfsc: e.target.value})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">UPI ID (for QR Generation)</label>
                        <input 
                          type="text"
                          placeholder="e.g. shivsharan52796@okaxis"
                          value={settings.upiId || ''}
                          onChange={e => setSettings({...settings, upiId: e.target.value})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Delivery / Shipping Settings */}
                  <div className="space-y-4 pt-4 border-t border-slate-850">
                    <h4 className="text-xxs uppercase tracking-wider font-mono font-bold text-amber-500">Shipping & Delivery Configurations</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Default Delivery Charge (₹)</label>
                        <input 
                          type="number"
                          value={settings.deliveryCharge !== undefined ? settings.deliveryCharge : 150}
                          onChange={e => setSettings({...settings, deliveryCharge: Number(e.target.value)})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                          min={0}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Free Delivery Threshold (₹) [Orders above this get Free Shipping]</label>
                        <input 
                          type="number"
                          value={settings.freeDeliveryThreshold !== undefined ? settings.freeDeliveryThreshold : 1500}
                          onChange={e => setSettings({...settings, freeDeliveryThreshold: Number(e.target.value)})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                          min={0}
                        />
                      </div>
                    </div>
                  </div>

                  {/* UI Copy Sections */}
                  <div className="space-y-4 pt-4 border-t border-slate-850">
                    <h4 className="text-xxs uppercase tracking-wider font-mono font-bold text-amber-500">Homepage Text Elements</h4>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Hero Title Banner</label>
                        <input 
                          type="text"
                          required
                          value={settings.heroTitle}
                          onChange={e => setSettings({...settings, heroTitle: e.target.value})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Hero Subtitle Text</label>
                        <input 
                          type="text"
                          required
                          value={settings.heroSubtitle}
                          onChange={e => setSettings({...settings, heroSubtitle: e.target.value})}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">About Heritage Title</label>
                      <input 
                        type="text"
                        required
                        value={settings.aboutTitle || "Our Heritage in Fatehpur"}
                        onChange={e => setSettings({...settings, aboutTitle: e.target.value})}
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">About Section Full Description</label>
                      <textarea 
                        rows={4}
                        required
                        value={settings.aboutDescription}
                        onChange={e => setSettings({...settings, aboutDescription: e.target.value})}
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                      ></textarea>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">Interactive Google Map URL</label>
                      <input 
                        type="text"
                        required
                        value={settings.googleMapUrl}
                        onChange={e => setSettings({...settings, googleMapUrl: e.target.value})}
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                      />
                    </div>
                  </div>

                  {/* Website Brand Images & Assets */}
                  <div className="space-y-4 pt-4 border-t border-slate-850">
                    <h4 className="text-xxs uppercase tracking-wider font-mono font-bold text-amber-500">Website Brand Images & Graphic Assets</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <ImageField 
                        value={settings.logoUrl || ''} 
                        onChange={(url) => setSettings({ ...settings, logoUrl: url })} 
                        storagePath="logo" 
                        label="Website Logo (Dynamic Header & Footer Logo)" 
                        recommendedSize="Square or circular icon (e.g., 512x512)" 
                        firestoreDoc="website_settings/studio"
                        firestoreField="logoUrl"
                      />
                      <ImageField 
                        value={settings.faviconUrl || ''} 
                        onChange={(url) => setSettings({ ...settings, faviconUrl: url })} 
                        storagePath="logo" 
                        label="Website Favicon Icon" 
                        recommendedSize="Small square (e.g., 32x32)" 
                        firestoreDoc="website_settings/studio"
                        firestoreField="faviconUrl"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <ImageField 
                        value={settings.heroImageUrl || ''} 
                        onChange={(url) => setSettings({ ...settings, heroImageUrl: url })} 
                        storagePath="banners" 
                        label="Hero Section Banner Background" 
                        recommendedSize="Ultra-wide high-res landscape (e.g., 1920x1080)" 
                        firestoreDoc="website_settings/studio"
                        firestoreField="heroImageUrl"
                      />
                      <ImageField 
                        value={settings.aboutImageUrl || ''} 
                        onChange={(url) => setSettings({ ...settings, aboutImageUrl: url })} 
                        storagePath="banners" 
                        label="About Heritage Image Showcase" 
                        recommendedSize="Portrait/Square (e.g., 800x800)" 
                        firestoreDoc="website_settings/studio"
                        firestoreField="aboutImageUrl"
                      />
                    </div>
                  </div>

                  {/* Team Members Management */}
                  <div className="space-y-4 pt-4 border-t border-slate-850">
                    <h4 className="text-xxs uppercase tracking-wider font-mono font-bold text-amber-500">Our Studio Team Members</h4>
                    <p className="text-slate-400 text-xxs">Add or modify team members shown on the about details or contact sections.</p>
                    <div className="space-y-4">
                      {(settings.team || []).map((member: any, index: number) => (
                        <div key={member.id || index} className="p-4 bg-slate-950 border border-slate-850 rounded-2xl flex flex-col sm:flex-row justify-between gap-4 items-start sm:items-center">
                          <div className="flex items-center gap-4">
                            {member.image ? (
                              <StudioImage src={member.image} fallback="" alt={member.name} className="h-10 w-10 rounded-full object-cover border border-amber-500/30" />
                            ) : (
                              <div className="h-10 w-10 rounded-full bg-slate-800 flex items-center justify-center text-slate-500 font-bold uppercase">{member.name ? member.name[0] : '?'}</div>
                            )}
                            <div>
                              <p className="font-bold text-white text-xs">{member.name || 'Unnamed Member'}</p>
                              <p className="text-xxs text-slate-400 font-mono uppercase tracking-wide">{member.role || 'No Role Set'}</p>
                            </div>
                          </div>
                          <div className="flex gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTeamMemberIndex(index);
                                setTeamMemberName(member.name || '');
                                setTeamMemberRole(member.role || '');
                                setShowTeamModal(true);
                              }}
                              className="px-3 py-1.5 bg-slate-900 border border-slate-800 hover:border-slate-700 text-white rounded-lg text-xxs font-semibold"
                            >
                              ✏️ Edit Info
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const updatedTeam = (settings.team || []).filter((_: any, i: number) => i !== index);
                                setSettings({ ...settings, team: updatedTeam });
                              }}
                              className="px-3 py-1.5 bg-rose-950/40 border border-rose-900/30 hover:bg-rose-900/40 text-rose-300 rounded-lg text-xxs font-semibold"
                            >
                              ✕ Remove
                            </button>
                          </div>
                          <div className="w-full sm:w-1/2">
                            <ImageField
                              value={member.image || ''}
                              onChange={(url) => {
                                const updatedTeam = [...(settings.team || [])];
                                updatedTeam[index] = { ...member, image: url };
                                setSettings({ ...settings, team: updatedTeam });
                              }}
                              storagePath="team"
                              label={`Photo for ${member.name || 'Member'}`}
                            />
                          </div>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTeamMemberIndex(null);
                          setTeamMemberName('');
                          setTeamMemberRole('');
                          setShowTeamModal(true);
                        }}
                        className="px-4 py-2 bg-slate-950 border border-slate-800 hover:border-amber-500/20 hover:text-amber-400 text-slate-400 font-extrabold text-xxs font-mono rounded-xl flex items-center gap-1.5 transition-all w-fit"
                      >
                        ➕ Add New Team Member
                      </button>
                    </div>
                  </div>

                  {/* Category Images Management */}
                  <div className="space-y-4 pt-4 border-t border-slate-850">
                    <h4 className="text-xxs uppercase tracking-wider font-mono font-bold text-amber-500">Portfolio & Store Category Banner Images</h4>
                    <p className="text-slate-400 text-xxs">Configure the cover/background images for portfolio and merchandise product categories.</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {['Wedding', 'Pre-Wedding', 'Engagement', 'Birthday', 'Maternity', 'Baby', 'Events', 'Cinematic Films', 'Album Designs'].map((cat) => (
                        <div key={cat} className="p-3 bg-slate-950 border border-slate-850 rounded-2xl space-y-2">
                          <p className="font-bold text-amber-400 text-[10px] font-mono uppercase tracking-wider">{cat} Category</p>
                          <ImageField
                            value={(settings.categoryImages || {})[cat] || ''}
                            onChange={(url) => {
                              const updatedCatImages = { ...(settings.categoryImages || {}), [cat]: url };
                              setSettings({ ...settings, categoryImages: updatedCatImages });
                            }}
                            storagePath="categories"
                            label="Category Background Cover"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Brand Identity, Instagram & SEO Configuration */}
                  <div className="space-y-4 pt-4 border-t border-slate-850">
                    <h4 className="text-xxs uppercase tracking-wider font-mono font-bold text-amber-500">Instagram Social & Global SEO Settings</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Studio Tagline</label>
                        <input
                          type="text"
                          value={settings.tagline || ''}
                          onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Creative Sub-Brand Name</label>
                        <input
                          type="text"
                          value={settings.creativeBrand || 'Arvind Creation'}
                          onChange={(e) => setSettings({ ...settings, creativeBrand: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Instagram Handle</label>
                        <input
                          type="text"
                          value={settings.instagramHandle || 'Shiv_photography_officel'}
                          onChange={(e) => setSettings({ ...settings, instagramHandle: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Instagram Profile URL</label>
                        <input
                          type="url"
                          value={settings.instagramUrl || ''}
                          onChange={(e) => setSettings({ ...settings, instagramUrl: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Google Business Profile Link</label>
                        <input
                          type="url"
                          value={settings.googleBusinessUrl || ''}
                          onChange={(e) => setSettings({ ...settings, googleBusinessUrl: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Canonical Website Domain</label>
                        <input
                          type="url"
                          value={settings.canonicalDomain || 'https://shiv-studio.vercel.app'}
                          onChange={(e) => setSettings({ ...settings, canonicalDomain: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">SEO Meta Title</label>
                      <input
                        type="text"
                        value={settings.seoTitle || ''}
                        onChange={(e) => setSettings({ ...settings, seoTitle: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">SEO Meta Description</label>
                      <textarea
                        rows={2}
                        value={settings.seoDescription || ''}
                        onChange={(e) => setSettings({ ...settings, seoDescription: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">SEO Meta Keywords</label>
                      <input
                        type="text"
                        value={settings.seoKeywords || ''}
                        onChange={(e) => setSettings({ ...settings, seoKeywords: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  {/* Instagram Gallery (Homepage Grid) */}
                  <div className="space-y-4 pt-4 border-t border-slate-850">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-xxs uppercase tracking-wider font-mono font-bold text-amber-500">Homepage Instagram Gallery</h4>
                        <p className="text-slate-400 text-xxs">Manage the Instagram showcase tiles displayed on the homepage.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const currentIg = Array.isArray(settings.instagramGallery) ? settings.instagramGallery : [];
                          setSettings({
                            ...settings,
                            instagramGallery: [
                              ...currentIg,
                              { id: `ig_${Date.now()}`, imageUrl: STUDIO_IMAGES.heroWedding, caption: 'SHIV STUDIO Moment', postUrl: settings.instagramUrl || 'https://www.instagram.com/Shiv_photography_officel/' }
                            ]
                          });
                        }}
                        className="px-3 py-1.5 bg-slate-950 border border-slate-800 hover:border-amber-500/40 text-amber-400 rounded-lg text-xxs font-mono font-bold"
                      >
                        + Add Instagram Tile
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {(settings.instagramGallery || []).map((tile: any, idx: number) => (
                        <div key={tile.id || idx} className="p-3 bg-slate-950 border border-slate-850 rounded-2xl space-y-2">
                          <div className="flex justify-between items-center">
                            <span className="text-[10px] font-mono text-amber-400 font-bold">Tile #{idx + 1}</span>
                            <button
                              type="button"
                              onClick={() => {
                                const updated = (settings.instagramGallery || []).filter((_: any, i: number) => i !== idx);
                                setSettings({ ...settings, instagramGallery: updated });
                              }}
                              className="text-rose-400 text-xxs hover:underline"
                            >
                              Remove
                            </button>
                          </div>
                          <input
                            type="text"
                            value={tile.caption || ''}
                            onChange={(e) => {
                              const updated = [...(settings.instagramGallery || [])];
                              updated[idx] = { ...tile, caption: e.target.value };
                              setSettings({ ...settings, instagramGallery: updated });
                            }}
                            placeholder="Caption..."
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xxs text-white outline-none"
                          />
                          <ImageField
                            value={tile.imageUrl || ''}
                            onChange={(url) => {
                              const updated = [...(settings.instagramGallery || [])];
                              updated[idx] = { ...tile, imageUrl: url };
                              setSettings({ ...settings, instagramGallery: updated });
                            }}
                            storagePath="instagram"
                            label="Tile Image"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSavingSettings}
                    className="w-full py-4 bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold rounded-xl uppercase font-mono tracking-wider transition-all disabled:opacity-60"
                  >
                    {isSavingSettings ? 'Saving Settings...' : 'Save and Deploy Settings Live'}
                  </button>
                </form>
              </div>
            )}

            {/* PACKAGES & PRICING MANAGER */}
            {activeTab === 'packages' && (
              <AdminPackageManager onTriggerConfirm={triggerConfirm} />
            )}

            {/* ADMIN PROFILE PANEL */}
            {activeTab === 'profile' && (
              <AdminProfilePanel />
            )}

            {/* 3. SERVICES CATALOG MANAGEMENT */}
            {activeTab === 'services' && (
              <div className="space-y-6 animate-fade-in">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-base font-bold text-white uppercase tracking-wider">Dynamic Studio Services Catalog</h3>
                    <p className="text-xxs text-slate-400">Configure photography packages and digital industrial printing services.</p>
                  </div>
                  <button
                    onClick={() => {
                      setEditingService(null);
                      setSTitle('');
                      setSSlug('');
                      setSCategory('Photography');
                      setSPrice(5000);
                      setSShortDescription('');
                      setSDescription('');
                      setSDeliverablesText('');
                      setSImage('');
                      setSIsPublished(true);
                      setSEnableGst(true);
                      setSGstPercent(18);
                      setSGstIncludedInPrice(true);
                      setShowServiceModal(true);
                    }}
                    className="px-4 py-2.5 bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold text-xs rounded-xl flex items-center gap-1.5 transition-all"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Create Service</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {services.map((s) => (
                    <div key={s.id} className="bg-slate-900 border border-slate-850 p-4 rounded-3xl flex flex-col justify-between">
                      <div>
                        <div className="relative">
                          <StudioImage 
                            src={s.coverImage || s.image} 
                            fallback={getImageForSlugOrCategory(s.title || s.category)}
                            alt={s.title} 
                            className="aspect-video rounded-2xl object-cover w-full bg-slate-950" 
                          />
                          {isEphemeralMediaUrl(s.coverImage || s.image) && (
                            <span className="absolute top-2 left-2 px-2 py-0.5 bg-amber-500 text-slate-950 text-[9px] font-bold font-mono uppercase rounded">
                              Re-upload image
                            </span>
                          )}
                        </div>
                        <div className="mt-4 space-y-1">
                          <span className="text-xxs font-mono font-bold uppercase tracking-wider text-amber-500 px-2 py-0.5 rounded bg-amber-500/10">
                            {s.category}
                          </span>
                          <h4 className="font-bold text-white text-sm line-clamp-1 mt-2">{s.title}</h4>
                          <p className="text-xxs text-slate-400 line-clamp-2 mt-1">{s.description}</p>
                          <p className="text-xs text-white font-extrabold font-mono mt-1">₹{Number(s.price || 0).toLocaleString('en-IN')}</p>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-850 flex gap-2">
                        <button
                          onClick={() => startEditService(s)}
                          className="flex-1 py-2 bg-slate-800 hover:bg-slate-750 text-slate-200 text-xxs font-bold rounded-xl flex items-center justify-center gap-1 transition-all"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          onClick={() => handleDeleteService(s.id)}
                          className="py-2 px-3 bg-slate-950 hover:bg-rose-500/10 border border-slate-850 hover:border-rose-500/35 text-rose-400 rounded-xl transition-all"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4. PRODUCT STORE CATALOG */}
            {activeTab === 'products' && (
              <div className="space-y-6 animate-fade-in text-xs">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-bold text-white uppercase tracking-wider">E-Store Merchandise Products</h3>
                    <p className="text-xxs text-slate-400">Manage albums, canvases, frames, custom printing variants, and track inventory.</p>
                  </div>
                  
                  <div className="flex items-center gap-3">
                    <button
                      onClick={openAddProductModal}
                      className="px-4 py-2.5 bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold text-xs rounded-xl flex items-center gap-1.5 transition-all shadow-lg"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Create Store Product</span>
                    </button>
                  </div>
                </div>

                {/* Filter & Search Bar */}
                <div className="bg-slate-900 border border-slate-850 p-4 rounded-2xl flex flex-col md:flex-row gap-3 items-center">
                  <div className="relative flex-1 w-full">
                    <input
                      type="text"
                      placeholder="Search catalog by Product Name, SKU, Barcode, or Category..."
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-850 rounded-xl pl-10 pr-4 py-2.5 text-white outline-none placeholder-slate-500"
                    />
                    <span className="absolute left-3.5 top-3.5 text-slate-500">
                      <Sliders className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  {productSearch && (
                    <button 
                      onClick={() => setProductSearch('')}
                      className="text-xxs font-semibold bg-slate-800 hover:bg-slate-750 text-slate-400 px-3 py-2 rounded-xl transition-all"
                    >
                      Clear Search
                    </button>
                  )}
                  <div className="text-xxs font-mono text-slate-400 self-center">
                    Found {
                      products.filter(p => {
                        const keyword = productSearch.toLowerCase().trim();
                        if (!keyword) return true;
                        return (
                          p.title?.toLowerCase().includes(keyword) ||
                          p.sku?.toLowerCase().includes(keyword) ||
                          p.barcode?.toLowerCase().includes(keyword) ||
                          p.category?.toLowerCase().includes(keyword)
                        );
                      }).length
                    } products
                  </div>
                </div>

                {/* Low Stock Overview Panel */}
                {products.filter(p => p.trackInventory !== false && p.stock < (p.minStockAlert !== undefined ? p.minStockAlert : 5)).length > 0 && (
                  <div className="bg-amber-500/10 border border-amber-500/30 p-4 rounded-2xl flex items-start gap-3">
                    <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h4 className="font-bold text-amber-400 text-xs">⚠️ Stock Alerts: Low Inventory Detected</h4>
                      <p className="text-slate-300 text-xxs">
                        The following items have dipped below their defined minimum stock threshold: {' '}
                        {products
                          .filter(p => p.trackInventory !== false && p.stock < (p.minStockAlert !== undefined ? p.minStockAlert : 5))
                          .map(p => `"${p.title}" (${p.stock} units)`).join(', ')}
                      </p>
                    </div>
                  </div>
                )}

                {/* Grid */}
                {products.filter(p => {
                  const keyword = productSearch.toLowerCase().trim();
                  if (!keyword) return true;
                  return (
                    p.title?.toLowerCase().includes(keyword) ||
                    p.sku?.toLowerCase().includes(keyword) ||
                    p.barcode?.toLowerCase().includes(keyword) ||
                    p.category?.toLowerCase().includes(keyword)
                  );
                }).length === 0 ? (
                  <div className="bg-slate-900 border border-slate-850 p-12 text-center rounded-3xl">
                    <ShoppingBag className="h-10 w-10 text-slate-600 mx-auto mb-3" />
                    <h4 className="font-bold text-white text-sm">No Store Products Found</h4>
                    <p className="text-slate-500 text-xs mt-1">Get started by creating your first e-store product catalog item or adjust your search.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {products
                      .filter(p => {
                        const keyword = productSearch.toLowerCase().trim();
                        if (!keyword) return true;
                        return (
                          p.title?.toLowerCase().includes(keyword) ||
                          p.sku?.toLowerCase().includes(keyword) ||
                          p.barcode?.toLowerCase().includes(keyword) ||
                          p.category?.toLowerCase().includes(keyword)
                        );
                      })
                      .map((p) => {
                        const isLow = p.trackInventory !== false && p.stock < (p.minStockAlert !== undefined ? p.minStockAlert : 5);
                        const displayFinalPrice = p.finalPrice || (p.price - (p.discountPrice || 0));
                        return (
                          <div key={p.id} className="bg-slate-900 border border-slate-850 p-4 rounded-3xl flex flex-col justify-between hover:border-slate-800 transition-all">
                            <div>
                              <div className="relative aspect-square rounded-2xl overflow-hidden bg-slate-950">
                                <StudioImage 
                                  src={p.image} 
                                  fallback={STUDIO_IMAGES.luxuryAlbumFrame}
                                  alt={p.title} 
                                  className="w-full h-full object-cover" 
                                />
                                
                                {/* Overlay Badges */}
                                <div className="absolute top-2 left-2 flex flex-col gap-1 z-10">
                                  {isLow && (
                                    <span className="px-2 py-0.5 bg-rose-500 text-white font-extrabold text-[9px] rounded uppercase tracking-wider">
                                      Low Stock
                                    </span>
                                  )}
                                  {p.labels?.featured && (
                                    <span className="px-2 py-0.5 bg-amber-400 text-slate-950 font-extrabold text-[9px] rounded uppercase tracking-wider">
                                      ★ Featured
                                    </span>
                                  )}
                                  {p.labels?.bestSeller && (
                                    <span className="px-2 py-0.5 bg-indigo-500 text-white font-extrabold text-[9px] rounded uppercase tracking-wider">
                                      Best Seller
                                    </span>
                                  )}
                                  {p.labels?.hotDeal && (
                                    <span className="px-2 py-0.5 bg-orange-500 text-white font-extrabold text-[9px] rounded uppercase tracking-wider">
                                      Hot Deal
                                    </span>
                                  )}
                                </div>

                                <div className="absolute bottom-2 right-2 bg-slate-950/80 px-2 py-0.5 rounded text-[10px] text-slate-300 font-mono">
                                  {p.unit || 'Piece'}
                                </div>
                              </div>

                              <div className="mt-4 space-y-2">
                                <div className="flex justify-between items-center">
                                  <span className="text-xxs font-mono font-bold uppercase tracking-wider text-indigo-400 px-2 py-0.5 rounded bg-indigo-500/10">
                                    {p.category}
                                  </span>
                                  <span className={`inline-flex items-center gap-1 text-[10px] font-semibold ${p.status === 'Inactive' ? 'text-slate-500' : 'text-emerald-400'}`}>
                                    <span className={`h-1.5 w-1.5 rounded-full ${p.status === 'Inactive' ? 'bg-slate-600' : 'bg-emerald-500'}`}></span>
                                    {p.status || 'Active'}
                                  </span>
                                </div>

                                <h4 className="font-bold text-white text-sm line-clamp-1">{p.title}</h4>
                                
                                {p.shortDescription && (
                                  <p className="text-slate-400 text-xxs line-clamp-2">{p.shortDescription}</p>
                                )}

                                <div className="bg-slate-950/40 p-2.5 rounded-xl space-y-1 text-xxs font-mono">
                                  <div className="flex justify-between">
                                    <span className="text-slate-500">SKU:</span>
                                    <span className="text-slate-300 select-all font-bold">{p.sku || 'N/A'}</span>
                                  </div>
                                  {p.barcode && (
                                    <div className="flex justify-between">
                                      <span className="text-slate-500">Barcode:</span>
                                      <span className="text-slate-300">{p.barcode}</span>
                                    </div>
                                  )}
                                  {p.brand && (
                                    <div className="flex justify-between">
                                      <span className="text-slate-500">Brand:</span>
                                      <span className="text-slate-300">{p.brand}</span>
                                    </div>
                                  )}
                                </div>

                                <div className="flex justify-between items-baseline pt-1">
                                  <div className="space-y-0.5">
                                    <span className="text-[10px] text-slate-500 uppercase font-mono tracking-wider">Store Price</span>
                                    {(() => {
                                      const activeVars = (p.variants || []).filter(v => v.status === 'Active');
                                      if (activeVars.length > 0) {
                                        const varPrices = activeVars.map(v => v.discountPrice && v.discountPrice > 0 ? v.discountPrice : v.price);
                                        const minV = Math.min(...varPrices);
                                        const maxV = Math.max(...varPrices);
                                        return (
                                          <div>
                                            <span className="text-sm text-amber-400 font-extrabold font-mono">
                                              {minV !== maxV
                                                ? `₹${minV.toLocaleString('en-IN')} - ₹${maxV.toLocaleString('en-IN')}`
                                                : `₹${minV.toLocaleString('en-IN')}`}
                                            </span>
                                            <span className="block text-[10px] text-slate-400 font-mono">
                                              {activeVars.length} Sizes Configured
                                            </span>
                                          </div>
                                        );
                                      }
                                      return (
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-sm text-white font-extrabold font-mono">₹{displayFinalPrice.toLocaleString('en-IN')}</span>
                                          {p.discountPrice && p.discountPrice > 0 && (
                                            <span className="text-slate-500 line-through text-xxs">₹{p.price}</span>
                                          )}
                                        </div>
                                      );
                                    })()}
                                  </div>
                                  
                                  <div className="text-right">
                                    <span className="text-[10px] text-slate-500 uppercase font-mono tracking-wider">Inventory</span>
                                    <p className={`font-mono text-xxs font-bold ${isLow ? 'text-rose-400' : 'text-slate-300'}`}>
                                      {p.trackInventory !== false ? `${p.stock} left` : 'Unlim. Stock'}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="mt-4 pt-3 border-t border-slate-850 flex gap-2">
                              <button
                                onClick={() => startEditProduct(p)}
                                className="flex-1 py-2 bg-slate-800 hover:bg-slate-750 text-slate-200 text-xxs font-bold rounded-xl flex items-center justify-center gap-1 transition-all"
                              >
                                <Edit3 className="h-3 w-3" />
                                <span>Edit Specs</span>
                              </button>
                              <button
                                onClick={() => handleDuplicateProduct(p)}
                                title="Duplicate product"
                                className="px-3 py-2 bg-slate-800 hover:bg-slate-750 border border-slate-800 text-slate-300 rounded-xl transition-all"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                              <button
                                onClick={() => handleDeleteProduct(p.id)}
                                className="py-2 px-3 bg-slate-950 hover:bg-rose-500/10 border border-slate-850 hover:border-rose-500/35 text-rose-400 rounded-xl transition-all"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            )}

            {/* 5. BOOKINGS MANAGEMENT */}
            {activeTab === 'bookings' && (
              <div className="bg-slate-900 border border-slate-850 rounded-3xl overflow-hidden p-6 space-y-6 shadow-xl animate-fade-in text-xs">
                <div>
                  <h3 className="text-base font-bold text-white uppercase tracking-wider border-b border-slate-850 pb-3">
                    Appointments & Event Shoot Bookings
                  </h3>
                  <p className="text-xxs text-slate-400 mt-1">Approve reservations, update payment tracking, and assign staff photographers for coverage.</p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xxs sm:text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-white font-semibold uppercase tracking-wide text-xxs font-mono">
                        <th className="py-2.5">Customer & ID</th>
                        <th className="py-2.5">Shoot details</th>
                        <th className="py-2.5">Financial Summary</th>
                        <th className="py-2.5">Staff Assigned</th>
                        <th className="py-2.5">Status</th>
                        <th className="py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850">
                      {bookings.map((bk) => (
                        <tr key={bk.id} className="hover:bg-slate-850/30">
                          <td className="py-3.5">
                            <p className="font-bold text-white">{bk.customerName}</p>
                            <p className="text-slate-400 text-xxs font-mono">{bk.customerPhone || bk.whatsappNumber || bk.customerEmail}</p>
                            <p className="text-slate-500 text-[10px] font-mono">#{bk.id.slice(0, 8).toUpperCase()}</p>
                          </td>
                          <td className="py-3.5">
                            <p className="font-semibold text-slate-200">{bk.packageName || bk.serviceTitle}</p>
                            <p className="text-slate-400 text-xxs">{bk.date} {bk.time ? `at ${bk.time}` : ''}</p>
                            {bk.location && <p className="text-slate-500 text-[10px] truncate max-w-[180px]">{bk.location}</p>}
                          </td>
                          <td className="py-3.5">
                            <p className="text-slate-300">Total: ₹{(bk.totalPrice || 0).toLocaleString('en-IN')}</p>
                            <p className="text-emerald-400 font-bold">Paid Adv: ₹{(bk.advancePaid || 0).toLocaleString('en-IN')}</p>
                          </td>
                          <td className="py-3.5">
                            <select
                              value={bk.photographerId || ''}
                              onChange={(e) => handleAssignPhotographer(bk.id, e.target.value)}
                              className="bg-slate-950 border border-slate-850 rounded text-xxs text-slate-300 px-2 py-1 outline-none"
                            >
                              <option value="">-- Assign Staff --</option>
                              {users
                                .filter(u => u.role === 'Photographer' || u.role === 'Admin' || u.role === 'Super Admin')
                                .map(u => <option key={u.uid} value={u.uid}>{u.fullName}</option>)
                              }
                            </select>
                          </td>
                          <td className="py-3.5">
                            <select
                              value={bk.status}
                              onChange={(e) => handleUpdateBookingStatus(bk.id, e.target.value as any)}
                              className="bg-slate-950 border border-slate-850 rounded text-xxs text-[#D4AF37] font-bold px-2 py-1 outline-none"
                            >
                              <option value="New">New</option>
                              <option value="Pending">Pending</option>
                              <option value="Contacted">Contacted</option>
                              <option value="Discussion">Discussion</option>
                              <option value="Confirmed">Confirmed</option>
                              <option value="Approved">Approved</option>
                              <option value="Completed">Completed</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>
                          </td>
                          <td className="py-3.5 text-right flex justify-end gap-1.5">
                            <a
                              href={buildWhatsAppUrl(
                                bk.whatsappNumber || bk.customerPhone || settings.whatsappNumber,
                                `Hello ${bk.customerName}, regarding your SHIV STUDIO booking (${bk.serviceTitle}) for ${bk.date}:`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 rounded-xl transition-all"
                              title="Reply on WhatsApp"
                            >
                              <MessageCircle className="h-4 w-4" />
                            </a>
                            <button
                              type="button"
                              onClick={() => { setSelectedDoc(bk); setSelectedType('booking'); }}
                              className="p-2 bg-slate-950 hover:bg-slate-850 text-slate-400 hover:text-white border border-slate-850 rounded-xl transition-all"
                              title="Receipt / Invoice"
                            >
                              <FileText className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 6. ORDERS MANUFACTURING PIPELINE */}
            {activeTab === 'orders' && (
              <div className="bg-slate-900 border border-slate-850 rounded-3xl overflow-hidden p-6 space-y-6 shadow-xl animate-fade-in text-xs">
                <div>
                  <h3 className="text-base font-bold text-white uppercase tracking-wider border-b border-slate-850 pb-3">
                    Store Print Job Orders & Customization Pipeline
                  </h3>
                  <p className="text-xxs text-slate-400 mt-1">Track payments, download client-provided design coordinates, and manage manufacturing status steps.</p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xxs sm:text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-white font-semibold uppercase tracking-wide text-xxs font-mono">
                        <th className="py-2.5">Order ID & Client</th>
                        <th className="py-2.5">Deliverables</th>
                        <th className="py-2.5">Customer Asset File</th>
                        <th className="py-2.5">Grand Total</th>
                        <th className="py-2.5">Manufacturing Step</th>
                        <th className="py-2.5 text-right">Receipt / Invoice</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850">
                      {orders.map((ord) => (
                        <tr key={ord.id} className="hover:bg-slate-850/30">
                          <td className="py-3.5 max-w-[220px]">
                            <p className="font-bold text-white">{ord.customerName}</p>
                            <p className="text-slate-500 text-xxs font-mono">#{ord.id.slice(0, 8).toUpperCase()}</p>
                            {ord.hasWeddingCards && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                <span className="text-[9px] uppercase font-mono font-bold px-1.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30">
                                  Wedding Card
                                </span>
                                {ord.proofStatus && (
                                  <span className="text-[9px] uppercase font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                                    Proof: {ord.proofStatus}
                                  </span>
                                )}
                              </div>
                            )}
                            {ord.weddingCardCustomization && (
                              <p className="text-[10px] text-neutral-300 font-mono mt-1">
                                {ord.weddingCardCustomization.groomName} &amp; {ord.weddingCardCustomization.brideName}
                              </p>
                            )}
                            {ord.customerRemark ? (
                              <div className="mt-1.5 p-2 bg-amber-500/10 border border-amber-500/20 rounded-lg text-[10px] text-amber-300 font-sans">
                                <span className="font-bold uppercase text-[9px] text-amber-400 block font-mono">Requirement / Remark:</span>
                                &quot;{ord.customerRemark}&quot;
                              </div>
                            ) : (
                              <p className="text-[10px] text-slate-600 mt-1 italic font-mono">No special requirement provided.</p>
                            )}
                          </td>
                          <td className="py-3.5 text-slate-300">
                            <ul className="list-disc pl-3 text-xxs space-y-0.5 text-slate-400">
                              {ord.items.map((it, k) => (
                                <li key={k} className="line-clamp-2">
                                  <span className="text-slate-200 font-medium">{it.productTitle}</span>
                                  {it.variantName && (
                                    <span className="text-amber-400 font-mono"> — Size: {it.variantName}</span>
                                  )}
                                  <span> • ₹{Number(it.price || 0).toLocaleString('en-IN')} (x{it.quantity})</span>
                                </li>
                              ))}
                            </ul>
                          </td>
                          <td className="py-3.5 text-slate-300 max-w-[220px]">
                            {((ord.uploadedFiles && ord.uploadedFiles.length > 0) || ord.uploadedFileUrl) && (
                              <button
                                type="button"
                                onClick={() => handleBulkDownload(ord.id, ord.customerName, ord.uploadedFiles || ord.uploadedFileUrl)}
                                disabled={downloadingOrderId === ord.id}
                                className="mb-2 w-full py-1.5 px-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20 rounded-lg font-bold text-[10px] flex items-center justify-center gap-1.5 transition-all select-none cursor-pointer"
                              >
                                {downloadingOrderId === ord.id ? (
                                  <>
                                    <span className="animate-spin inline-block h-3 w-3 border-2 border-amber-400 border-t-transparent rounded-full shrink-0" />
                                    <span className="truncate">{downloadProgress}</span>
                                  </>
                                ) : (
                                  <>
                                    <FolderArchive className="h-3.5 w-3.5 shrink-0" />
                                    <span>Bulk Download All ZIP</span>
                                  </>
                                )}
                              </button>
                            )}

                            {ord.uploadedFiles && ord.uploadedFiles.length > 0 ? (
                              <div className="flex flex-col gap-2 max-h-48 overflow-y-auto pr-1">
                                {ord.uploadedFiles.map((f, fIdx) => {
                                  const targetUrl = f.originalFileUrl || f.url || '';
                                  const targetName = f.originalFileName || f.name || `Asset_${fIdx + 1}.jpg`;
                                  const fSize = f.originalFileSize ? `${(f.originalFileSize / (1024 * 1024)).toFixed(2)} MB` : '';
                                  const fType = f.originalFileType ? f.originalFileType.split('/')[1]?.toUpperCase() : 'FILE';

                                  return (
                                    <div key={fIdx} className="bg-slate-950 p-2 rounded-xl border border-slate-800 space-y-1">
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="text-white font-mono text-[10px] font-bold truncate max-w-[120px]" title={targetName}>
                                          📄 {targetName}
                                        </span>
                                        <span className="text-emerald-400 text-[9px] font-bold bg-emerald-500/10 px-1 py-0.5 rounded border border-emerald-500/20 shrink-0">
                                          Original ✓
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between text-[9px] text-slate-400 font-mono">
                                        <span>{fSize || 'Full Quality'}</span>
                                        <span>{fType}</span>
                                      </div>
                                      <div className="flex items-center gap-1 pt-1">
                                        <a
                                          href={isFsMediaUrl(targetUrl) ? '#download-file' : targetUrl}
                                          target={isFsMediaUrl(targetUrl) ? undefined : '_blank'}
                                          rel={isFsMediaUrl(targetUrl) ? undefined : 'noopener noreferrer'}
                                          onClick={(e) => {
                                            if (isFsMediaUrl(targetUrl)) {
                                              e.preventDefault();
                                              downloadOriginalFile(targetUrl, targetName);
                                            }
                                          }}
                                          className="flex-1 py-1 px-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[9px] font-bold text-center transition-all"
                                        >
                                          {isFsMediaUrl(targetUrl) ? 'Open' : 'Preview'}
                                        </a>
                                        <button
                                          type="button"
                                          onClick={() => downloadOriginalFile(targetUrl, targetName)}
                                          className="flex-1 py-1 px-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20 rounded text-[9px] font-bold flex items-center justify-center gap-1 transition-all"
                                          title="Download full quality original file"
                                        >
                                          <Download className="h-3 w-3" />
                                          <span>Download</span>
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : ord.uploadedFileUrl ? (
                              <div className="bg-slate-950 p-2 rounded-xl border border-slate-800 space-y-1">
                                <p className="text-white font-mono text-[10px] font-bold truncate">{ord.uploadedFileName || 'Original Photo'}</p>
                                <div className="flex items-center gap-1 pt-1">
                                  <a
                                    href={isFsMediaUrl(ord.uploadedFileUrl) ? '#download-file' : ord.uploadedFileUrl}
                                    target={isFsMediaUrl(ord.uploadedFileUrl) ? undefined : '_blank'}
                                    rel={isFsMediaUrl(ord.uploadedFileUrl) ? undefined : 'noopener noreferrer'}
                                    onClick={(e) => {
                                      if (isFsMediaUrl(ord.uploadedFileUrl!)) {
                                        e.preventDefault();
                                        downloadOriginalFile(ord.uploadedFileUrl!, ord.uploadedFileName || 'original_photo.jpg');
                                      }
                                    }}
                                    className="flex-1 py-1 px-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[9px] font-bold text-center"
                                  >
                                    {isFsMediaUrl(ord.uploadedFileUrl) ? 'Open' : 'Preview'}
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => downloadOriginalFile(ord.uploadedFileUrl!, ord.uploadedFileName || 'original_photo.jpg')}
                                    className="flex-1 py-1 px-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20 rounded text-[9px] font-bold flex items-center justify-center gap-1"
                                  >
                                    <Download className="h-3 w-3" />
                                    <span>Download</span>
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-600 font-mono text-xxs">No upload provided</span>
                            )}
                          </td>
                          <td className="py-3.5 text-white font-bold">₹{ord.total.toLocaleString('en-IN')}</td>
                          <td className="py-3.5">
                            <select
                              value={ord.status}
                              onChange={(e) => handleUpdateOrderStatus(ord.id, e.target.value as any)}
                              className="bg-slate-950 border border-slate-850 rounded text-xxs text-amber-500 font-extrabold px-2 py-1 outline-none"
                            >
                              <option value="Pending">Pending</option>
                              <option value="Accepted">Accepted</option>
                              <option value="Designing">Designing</option>
                              <option value="Printing">Printing</option>
                              <option value="Ready">Ready</option>
                              <option value="Shipped">Shipped</option>
                              <option value="Delivered">Delivered</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>
                          </td>
                          <td className="py-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => { setSelectedDoc(ord); setSelectedType('order'); }}
                                className="p-2 bg-slate-950 hover:bg-slate-850 text-slate-400 hover:text-white border border-slate-850 rounded-xl transition-all"
                                title="Invoice Certificate"
                              >
                                <FileText className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 7. EXPENSES LEDGER */}
            {activeTab === 'expenses' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 animate-fade-in text-xs font-sans">
                {/* Log expense form */}
                <div className="bg-slate-900 border border-slate-850 p-4 sm:p-6 rounded-3xl space-y-4">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-slate-850 pb-3">Log Capital Expense</h3>
                  <form onSubmit={handleAddExpenseSubmit} className="space-y-4 text-xs font-sans">
                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">Expense Category</label>
                      <select
                        value={expCategory}
                        onChange={(e) => setExpCategory(e.target.value as any)}
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-500"
                      >
                        <option value="Rent">Rent</option>
                        <option value="Salary">Salary</option>
                        <option value="Electricity">Electricity</option>
                        <option value="Equipment">Equipment</option>
                        <option value="Printing Material">Printing Material</option>
                        <option value="Travel">Travel</option>
                        <option value="Maintenance">Maintenance</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">Log Amount (INR)</label>
                      <input
                        type="number"
                        required
                        value={expAmount}
                        onChange={(e) => setExpAmount(Number(e.target.value))}
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">Payment Narration Description</label>
                      <input
                        type="text"
                        required
                        value={expDesc}
                        onChange={(e) => setExpDesc(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                        placeholder="Velvet papers / printing cartridges restock"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full py-3 bg-rose-500 hover:bg-rose-600 text-white font-bold rounded-xl uppercase font-mono text-xxs tracking-wider transition-all"
                    >
                      Confirm Debit Flow
                    </button>
                  </form>
                </div>

                {/* historical logs list */}
                <div className="lg:col-span-2 bg-slate-900 border border-slate-850 p-4 sm:p-6 rounded-3xl space-y-4">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-slate-850 pb-3">Historical Expense Statements</h3>
                  <div className="divide-y divide-slate-850 max-h-[400px] overflow-y-auto">
                    {expenses.map((exp) => (
                      <div key={exp.id} className="py-3 flex justify-between items-center text-xs">
                        <div>
                          <p className="font-bold text-white">{exp.category}</p>
                          <p className="text-xxs text-slate-500 mt-0.5">{exp.description} | {exp.date}</p>
                        </div>
                        <span className="font-bold text-rose-400 font-mono">-₹{exp.amount.toLocaleString('en-IN')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 8. GALLERY SHOWCASE MANAGEMENT */}
            {activeTab === 'gallery' && (
              <div className="space-y-6 animate-fade-in">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-base font-bold text-white uppercase tracking-wider">Showcase Gallery Portfolio</h3>
                    <p className="text-xxs text-slate-400">Configure client-facing photo album showcase category sliders.</p>
                  </div>
                  <button
                    onClick={() => {
                      setEditingGallery(null);
                      setGTitle('');
                      setGCategory('Wedding');
                      setGImageUrl('');
                      setGIsFeatured(false);
                      setShowGalleryModal(true);
                    }}
                    className="px-4 py-2.5 bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold text-xs rounded-xl flex items-center gap-1.5 transition-all"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Upload Portfolio Photo</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 font-sans text-xs">
                  {gallery.map((g) => (
                    <div key={g.id} className="bg-slate-900 border border-slate-850 p-3 rounded-2xl relative group">
                      <div className="relative">
                        <StudioImage
                          src={g.imageUrl}
                          fallback={getImageForSlugOrCategory(g.category)}
                          alt={g.title}
                          className="aspect-video w-full object-cover rounded-xl bg-slate-950"
                        />
                        {isEphemeralMediaUrl(g.imageUrl) && (
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 bg-amber-500 text-slate-950 text-[9px] font-bold font-mono uppercase rounded">
                            Re-upload image
                          </span>
                        )}
                      </div>
                      <div className="mt-2.5">
                        <p className="font-semibold text-white truncate">{g.title || 'Portfolio Work'}</p>
                        <p className="text-xxs text-slate-500 font-mono uppercase">{g.category}</p>
                        {g.isFeatured && (
                          <span className="inline-block mt-1 text-[10px] text-amber-500 font-bold bg-amber-500/10 px-1.5 py-0.5 rounded">Featured ⭐</span>
                        )}
                      </div>
                      <div className="mt-3 flex gap-1 pt-2 border-t border-slate-850">
                        <button 
                          onClick={() => startEditGallery(g)}
                          className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-750 text-slate-300 rounded text-xxs font-bold"
                        >
                          Edit
                        </button>
                        <button 
                          onClick={() => handleDeleteGallery(g.id)}
                          className="px-2 py-1.5 bg-slate-950 hover:bg-rose-500/10 hover:text-rose-400 border border-slate-850 rounded text-slate-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 8.5. VIDEO STUDIO VAULT */}
            {activeTab === 'videos' && ENABLE_VIDEO_MANAGEMENT && (
              <div className="animate-fade-in">
                <AdminVideoManager />
              </div>
            )}

            {/* WEDDING CARDS TAB */}
            {activeTab === 'wedding-cards' && (
              <AdminWeddingCardManager />
            )}

            {/* 9. OFFERS AND COUPONS TAB */}
            {activeTab === 'offers' && (
              <AdminCouponManager 
                products={products} 
                services={services} 
                onTriggerConfirm={triggerConfirm} 
              />
            )}

            {/* 10. REVIEWS & OWNER REPLY */}
            {activeTab === 'reviews' && (
              <div className="bg-slate-900 border border-slate-850 p-6 rounded-3xl space-y-6 animate-fade-in text-xs font-sans">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-850 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-white uppercase tracking-wider">
                      Customer Testimonials & Reviews
                    </h3>
                    <p className="text-xxs text-slate-400 mt-1">Manage verified client reviews shown on the homepage, reply to clients, or control visibility.</p>
                  </div>
                  <button
                    type="button"
                    onClick={openAddReviewModal}
                    className="px-4 py-2 bg-[#D4AF37] hover:bg-[#c5a028] text-[#111111] font-extrabold text-xs rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Verified Review</span>
                  </button>
                </div>

                <div className="space-y-4 max-h-[500px] overflow-y-auto">
                  {reviews.length === 0 ? (
                    <p className="text-slate-500 text-center py-8 font-mono">No client reviews published yet. Click "Add Verified Review" to add authentic client feedback.</p>
                  ) : (
                    reviews.map((rev) => (
                      <div key={rev.id} className="p-4 bg-slate-950 rounded-2xl border border-slate-850 space-y-3">
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="font-bold text-white text-xs">{rev.customerName}</p>
                            <p className="text-slate-500 text-xxs font-mono">
                              {rev.date} • {rev.serviceCategory || 'Studio Client'} • Rated: {rev.rating}/5 • {rev.isPublished === false ? 'Hidden' : 'Published'}
                            </p>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => startEditReview(rev)}
                              className="px-3 py-1 bg-slate-800 hover:bg-slate-750 text-slate-300 rounded text-xxs font-bold transition-all"
                            >
                              Edit / Reply
                            </button>
                            <button
                              onClick={() => handleDeleteReview(rev.id)}
                              className="p-1 text-slate-500 hover:text-rose-500 transition-all"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        <p className="text-slate-300 italic text-xxs sm:text-xs">"{rev.comment}"</p>

                        {rev.reply && (
                          <div className="pl-4 border-l-2 border-amber-500 bg-slate-900 p-2.5 rounded-r-xl">
                            <p className="text-xxs text-amber-500 font-bold uppercase tracking-wider">Studio Response</p>
                            <p className="text-slate-400 text-xxs mt-0.5 leading-normal">{rev.reply}</p>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* OFFER BANNERS PROMOTIONS */}
            {activeTab === 'offer-banners' && (
              <div className="animate-fade-in">
                <AdminOfferBannerManager />
              </div>
            )}

            {/* 11. CUSTOMER DATABASE */}
            {activeTab === 'customers' && (
              <div className="bg-slate-900 border border-slate-850 rounded-3xl overflow-hidden p-6 space-y-6 shadow-xl animate-fade-in text-xs font-sans">
                <div>
                  <h3 className="text-base font-bold text-white uppercase tracking-wider border-b border-slate-850 pb-3">Registered Customer Base</h3>
                  <p className="text-xxs text-slate-400 mt-1">Configure security system accounts, view histories, or promote/demote employee roles.</p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xxs sm:text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-white font-semibold uppercase tracking-wide text-xxs font-mono">
                        <th className="py-2.5">UID / Registered Profile</th>
                        <th className="py-2.5">Mobile Contact</th>
                        <th className="py-2.5">Email Inbox</th>
                        <th className="py-2.5">System Access Role</th>
                        <th className="py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850">
                      {users.map((us) => (
                        <tr key={us.uid} className="hover:bg-slate-850/30">
                          <td className="py-3.5">
                            <p className="font-bold text-white">{us.fullName}</p>
                            <p className="text-slate-500 text-xxs font-mono">#{us.uid.slice(0, 8).toUpperCase()}</p>
                          </td>
                          <td className="py-3.5 text-slate-300">{us.phone || 'N/A'}</td>
                          <td className="py-3.5 text-slate-400 font-mono">{us.email}</td>
                          <td className="py-3.5">
                            <select
                              value={us.role}
                              onChange={(e) => handleUpdateUserRole(us.uid, e.target.value as any)}
                              className="bg-slate-950 border border-slate-850 rounded text-xxs text-amber-500 font-bold px-2 py-1 outline-none"
                            >
                              <option value="Super Admin">Super Admin</option>
                              <option value="Admin">Admin</option>
                              <option value="Photographer">Photographer</option>
                              <option value="Designer">Designer</option>
                              <option value="Printing Staff">Printing Staff</option>
                              <option value="Customer">Customer</option>
                            </select>
                          </td>
                          <td className="py-3.5 text-right">
                            <button
                              onClick={() => { setSelectedUser(us); setShowCustomerModal(true); }}
                              className="px-3 py-1.5 bg-slate-950 hover:bg-slate-850 border border-slate-850 rounded-xl text-xxs text-slate-300 font-bold transition-all"
                            >
                              View History
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 12. CLIENT CONTACT INBOXES */}
            {activeTab === 'inquiries' && (
              <div className="bg-slate-900 border border-slate-850 rounded-3xl overflow-hidden p-6 space-y-6 shadow-xl animate-fade-in text-xs font-sans">
                <div>
                  <h3 className="text-base font-bold text-white uppercase tracking-wider border-b border-slate-850 pb-3">
                    Client Enquiries & Lead Tracker ({inquiries.length})
                  </h3>
                  <p className="text-xxs text-slate-400 mt-1">Manage website enquiries, update follow-up status, or reply directly on WhatsApp.</p>
                </div>

                <div className="space-y-4 max-h-[560px] overflow-y-auto">
                  {inquiries.length === 0 ? (
                    <p className="text-slate-500 text-center py-10 font-mono">No customer inquiries received yet.</p>
                  ) : (
                    inquiries.map((inq) => (
                      <div key={inq.id} className="p-4 bg-slate-950 border border-slate-850 rounded-2xl space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              {inq.enquiryNumber && (
                                <span className="text-[10px] font-mono text-[#D4AF37] bg-[#D4AF37]/10 px-2 py-0.5 rounded">
                                  {inq.enquiryNumber}
                                </span>
                              )}
                              <h4 className="font-bold text-white text-xs">{inq.fullName || inq.name || 'Guest'}</h4>
                            </div>
                            <p className="text-slate-400 text-xxs font-mono mt-1">
                              {inq.phone || inq.customerPhone} {inq.email ? `| ${inq.email}` : ''} {inq.service ? `| Service: ${inq.service}` : ''} | {inq.createdAt?.split('T')[0]}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <select
                              value={inq.status || 'New'}
                              onChange={(e) => handleUpdateInquiryStatus(inq.id, e.target.value)}
                              className="bg-slate-900 border border-slate-800 rounded-lg text-xxs text-[#D4AF37] font-bold px-2.5 py-1.5 outline-none"
                            >
                              <option value="New">New</option>
                              <option value="Contacted">Contacted</option>
                              <option value="Discussion">Discussion</option>
                              <option value="Confirmed">Confirmed</option>
                              <option value="Completed">Completed</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>

                            <a
                              href={buildWhatsAppUrl(
                                inq.whatsappNumber || inq.phone || inq.customerPhone || settings.whatsappNumber,
                                `Hello ${inq.fullName || inq.name || ''}, thank you for contacting SHIV STUDIO regarding ${inq.service || inq.subject || 'photography & creative services'}.`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 rounded-lg"
                              title="Reply via WhatsApp"
                            >
                              <MessageCircle className="h-4 w-4" />
                            </a>

                            <button
                              type="button"
                              onClick={() => handleDeleteInquiry(inq.id)}
                              className="p-2 text-slate-500 hover:text-rose-500 transition-all"
                              title="Delete Enquiry"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        <p className="text-slate-300 leading-normal text-xxs sm:text-xs bg-slate-900/60 p-3 rounded-xl border border-slate-800/70">
                          "{inq.message}"
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* 13. BLOG ARTICLES MANAGEMENT */}
            {activeTab === 'blogs' && (
              <div className="space-y-6 animate-fade-in">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-base font-bold text-white uppercase tracking-wider">Dynamic Blog Articles</h3>
                    <p className="text-xxs text-slate-400">Configure photography, printing press news, and studio insights blogs.</p>
                  </div>
                  <button
                    onClick={() => handleOpenBlogModal()}
                    className="px-4 py-2.5 bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold text-xs rounded-xl flex items-center gap-1.5 transition-all"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Create Blog Post</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs font-sans">
                  {blogs.length === 0 ? (
                    <div className="col-span-full text-center py-12 bg-slate-900 border border-slate-850 rounded-3xl">
                      <p className="text-slate-500 font-mono">No blog articles published yet.</p>
                    </div>
                  ) : (
                    blogs.map((b) => (
                      <div key={b.id} className="bg-slate-900 border border-slate-850 p-4 rounded-3xl flex flex-col justify-between">
                        <div className="space-y-3">
                          {b.image && (
                            <StudioImage src={b.image} fallback={STUDIO_IMAGES.heroWedding} alt={b.title} className="w-full h-40 object-cover rounded-2xl border border-slate-800" />
                          )}
                          <div>
                            <span className="px-2 py-0.5 bg-amber-500/10 text-amber-400 font-mono text-[10px] uppercase font-bold rounded">{b.category}</span>
                            <h4 className="font-bold text-white text-sm mt-1">{b.title}</h4>
                            <p className="text-xxs text-slate-500 font-mono mt-0.5">By {b.author || 'Shiv Studio Team'} | {b.date?.split('T')[0]}</p>
                          </div>
                          <p className="text-slate-400 text-xxs sm:text-xs leading-relaxed line-clamp-2">{b.excerpt}</p>
                        </div>

                        <div className="flex justify-between items-center mt-4 pt-4 border-t border-slate-850/60">
                          <button
                            onClick={() => handleOpenBlogModal(b)}
                            className="px-3.5 py-1.5 bg-slate-950 border border-slate-800 hover:border-slate-700 text-white rounded-lg text-xxs font-semibold"
                          >
                            ✏️ Edit Article
                          </button>
                          <button
                            onClick={() => handleDeleteBlog(b.id)}
                            className="px-3.5 py-1.5 bg-rose-950/40 border border-rose-900/30 hover:bg-rose-900/40 text-rose-300 rounded-lg text-xxs font-semibold"
                          >
                            ✕ Delete
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

          </div>
        </div>
      </div>

      {/* MODAL WINDOWS */}

      {/* Product Modal */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/95 backdrop-blur-md">
          <div className="relative w-full max-w-5xl bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 md:p-8 text-white text-xs font-sans max-h-[92vh] overflow-y-auto shadow-2xl">
            <button 
              onClick={() => setShowProductModal(false)} 
              className="absolute top-5 right-5 p-2 text-slate-400 hover:text-white transition-colors bg-slate-950/50 hover:bg-slate-950/80 rounded-full"
            >
              ✕
            </button>
            
            <div className="flex items-center gap-2 mb-2 text-amber-500 font-bold uppercase tracking-wider text-xs">
              <span>⚡ e-Commerce Control Engine</span>
            </div>
            <h3 className="text-base font-extrabold text-white tracking-tight mb-4">
              {editingProduct ? `Edit product specifications: ${pTitle}` : 'Configure New Professional Product Listing'}
            </h3>

            {/* Sub-tab Selectors */}
            <div className="flex flex-row overflow-x-auto lg:flex-wrap gap-2 pb-3 mb-6 border-b border-slate-800 font-mono text-xxs tracking-wider uppercase font-bold scrollbar-none">
              {[
                { id: 'basic', label: '1. Basic Info & Media' },
                { id: 'pricing', label: '2. Pricing & Inventory' },
                { id: 'customization', label: '3. Personalization & Printing' },
                { id: 'variants', label: '4. Frame Sizes & Variants' },
                { id: 'delivery', label: '5. Fulfillment & Logistics' },
                { id: 'seo', label: '6. SEO & Metadata' },
                { id: 'preview', label: '👁 Live Card Preview' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPDrawerTab(tab.id as any)}
                  className={`px-3 py-2 rounded-xl transition-all shrink-0 whitespace-nowrap ${
                    pDrawerTab === tab.id
                      ? 'bg-amber-400 text-slate-950 font-extrabold shadow-md'
                      : 'bg-slate-950/60 hover:bg-slate-850 text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Form Container */}
            <form onSubmit={handleSaveProduct} className="space-y-6">
              
              {/* TAB 1: BASIC INFO */}
              {pDrawerTab === 'basic' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fade-in">
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold flex justify-between items-center">
                        <span>Product Title <span className="text-amber-500">*</span></span>
                        <span className="text-xxs font-normal text-slate-500">Auto generates SKU & Slug</span>
                      </label>
                      <input 
                        type="text" 
                        required 
                        value={pTitle} 
                        onChange={(e) => handleTitleChange(e.target.value)} 
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-400/50" 
                        placeholder="e.g. Premium Teakwood LED Acrylic Frame" 
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Store Category <span className="text-amber-500">*</span></label>
                        <select 
                          value={pCategory} 
                          onChange={(e) => setPCategory(e.target.value)} 
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-400/50"
                        >
                          <option value="Photo Frame">Photo Frame</option>
                          <option value="Canvas">Canvas</option>
                          <option value="LED Frame">LED Frame</option>
                          <option value="Photo Album">Photo Album</option>
                          <option value="Wedding Album">Wedding Album</option>
                          <option value="Mug Printing">Mug Printing</option>
                          <option value="T Shirt Printing">T Shirt Printing</option>
                          <option value="Keychains">Keychains</option>
                          <option value="Custom Gift">Custom Gift</option>
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Catalog Status</label>
                        <select 
                          value={pStatus} 
                          onChange={(e) => setPStatus(e.target.value as any)} 
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                        >
                          <option value="Active">Active (Publicly Visible)</option>
                          <option value="Inactive">Inactive (Hidden/Draft)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Manufacturer Brand</label>
                        <input 
                          type="text" 
                          value={pBrand} 
                          onChange={(e) => setPBrand(e.target.value)} 
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" 
                          placeholder="e.g. Shiv Studio Original" 
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold flex justify-between items-center">
                          <span>Unique SKU / Code</span>
                          <span className="text-[10px] text-amber-500/80 hover:underline cursor-pointer" onClick={() => setPSku(`SKU-PROD-${Math.floor(1000 + Math.random()*9000)}`)}>Gen SKU</span>
                        </label>
                        <input 
                          type="text" 
                          value={pSku} 
                          onChange={(e) => setPSku(e.target.value)} 
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" 
                          placeholder="e.g. SKU-LED-109" 
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">Short Blurb (Catalog Excerpt)</label>
                      <input 
                        type="text" 
                        value={pShortDescription} 
                        onChange={(e) => setPShortDescription(e.target.value)} 
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" 
                        placeholder="Brief 1-sentence sales pitch for catalog grid..." 
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">Product Specifications (Detailed Specs)</label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-950/40 border border-slate-850 rounded-xl">
                        <input 
                          type="text" 
                          placeholder="Material (e.g. Teakwood)" 
                          value={pSpecMaterial} 
                          onChange={(e) => setPSpecMaterial(e.target.value)} 
                          className="bg-slate-950 border border-slate-850 text-xxs p-2 rounded outline-none text-slate-200" 
                        />
                        <input 
                          type="text" 
                          placeholder="Size (e.g. 12x18 inches)" 
                          value={pSpecSize} 
                          onChange={(e) => setPSpecSize(e.target.value)} 
                          className="bg-slate-950 border border-slate-850 text-xxs p-2 rounded outline-none text-slate-200" 
                        />
                        <input 
                          type="text" 
                          placeholder="Weight (e.g. 1.2 kg)" 
                          value={pSpecWeight} 
                          onChange={(e) => setPSpecWeight(e.target.value)} 
                          className="bg-slate-950 border border-slate-850 text-xxs p-2 rounded outline-none text-slate-200" 
                        />
                        <input 
                          type="text" 
                          placeholder="Color (e.g. Warm White)" 
                          value={pSpecColor} 
                          onChange={(e) => setPSicolor(e.target.value)} 
                          className="bg-slate-950 border border-slate-850 text-xxs p-2 rounded outline-none text-slate-200" 
                        />
                        <input 
                          type="text" 
                          placeholder="Finish (e.g. Matte Polish)" 
                          value={pSpecFinish} 
                          onChange={(e) => setPSpecFinish(e.target.value)} 
                          className="bg-slate-950 border border-slate-850 text-xxs p-2 rounded outline-none text-slate-200" 
                        />
                        <input 
                          type="text" 
                          placeholder="Warranty (e.g. 1 Year Brand)" 
                          value={pSpecWarranty} 
                          onChange={(e) => setPSpecWarranty(e.target.value)} 
                          className="bg-slate-950 border border-slate-850 text-xxs p-2 rounded outline-none text-slate-200" 
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <ImageField
                      value={pImage}
                      onChange={setPImage}
                      storagePath="products"
                      label="Primary Product Image (Cover) *"
                      recommendedSize="800x800 px (1:1 Ratio)"
                    />
                    
                    <MultiImageField
                      value={pImages}
                      onChange={setPImages}
                      storagePath="products"
                      label="Product Catalog Slideshow Images (Max 10MB)"
                    />

                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">Product Description</label>
                      <textarea 
                        rows={3} 
                        value={pDescription} 
                        onChange={(e) => setPDescription(e.target.value)} 
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-400/50" 
                        placeholder="Full specs, customer instructions, package contents, power source..."
                      ></textarea>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: PRICING & INVENTORY */}
              {pDrawerTab === 'pricing' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fade-in text-slate-300">
                  <div className="space-y-4 bg-slate-950/30 p-5 rounded-2xl border border-slate-850/80">
                    <h4 className="font-bold text-white text-xs uppercase tracking-wider border-b border-slate-850 pb-2 mb-3 text-amber-400">📊 Pricing Book</h4>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Cost Price (INR)</label>
                        <input 
                          type="number" 
                          value={pCostPrice} 
                          onChange={(e) => setPCostPrice(Number(e.target.value))} 
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" 
                          placeholder="Purchase price/Material cost"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Selling Price (INR) <span className="text-amber-500">*</span></label>
                        <input 
                          type="number" 
                          required 
                          value={pPrice} 
                          onChange={(e) => setPPrice(Number(e.target.value))} 
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" 
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Discount Deduction (INR)</label>
                        <input 
                          type="number" 
                          value={pDiscountPrice} 
                          onChange={(e) => setPDiscountPrice(Number(e.target.value))} 
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" 
                          placeholder="Subtracts from selling price"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Auto Discount %</label>
                        <div className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-slate-400 font-mono font-bold">
                          {pPrice > 0 ? Math.round((pDiscountPrice / pPrice) * 100) : 0}% Off
                        </div>
                      </div>
                    </div>

                     <div className="p-3 bg-slate-950 rounded-xl border border-slate-850 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <span className="text-slate-300 font-bold text-xxs uppercase tracking-wider">GST Status for Product</span>
                          <div className="flex flex-wrap items-center gap-3 font-mono text-xxs">
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input 
                                type="radio" 
                                name="pEnableGstRadio" 
                                checked={pEnableGst === true} 
                                onChange={() => setPEnableGst(true)} 
                                className="accent-amber-400" 
                              />
                              <span className="text-emerald-400 font-bold">☑ Enable GST</span>
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input 
                                type="radio" 
                                name="pEnableGstRadio" 
                                checked={pEnableGst === false} 
                                onChange={() => setPEnableGst(false)} 
                                className="accent-amber-400" 
                              />
                              <span className="text-slate-400 font-bold">☐ Disable GST</span>
                            </label>
                          </div>
                        </div>

                        {pEnableGst && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-850 animate-fade-in">
                            <div className="space-y-1">
                              <label className="text-slate-400 font-semibold text-xxs">GST Percentage</label>
                              <select 
                                value={pGstPercent} 
                                onChange={(e) => setPGstPercent(Number(e.target.value))} 
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-white outline-none text-xs"
                              >
                                <option value="0">0% (Exempt)</option>
                                <option value="5">5% (Utility)</option>
                                <option value="12">12% (Standard)</option>
                                <option value="18">18% (Services/Design)</option>
                                <option value="28">28% (Luxury)</option>
                              </select>
                            </div>

                            <div className="space-y-1">
                              <label className="text-slate-400 font-semibold text-xxs">GST Included in Price?</label>
                              <select 
                                value={pGstIncludedInPrice ? 'yes' : 'no'} 
                                onChange={(e) => setPGstIncludedInPrice(e.target.value === 'yes')} 
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-white outline-none text-xs"
                              >
                                <option value="yes">Yes (Tax Inclusive)</option>
                                <option value="no">No (Tax Extra)</option>
                              </select>
                            </div>

                            <div className="space-y-1">
                              <label className="text-slate-400 font-semibold text-xxs">HSN / SAC Code</label>
                              <input 
                                type="text" 
                                value={pHsnCode} 
                                onChange={(e) => setPHsnCode(e.target.value)} 
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-white outline-none text-xs font-mono" 
                                placeholder="e.g. 49119100" 
                              />
                            </div>
                          </div>
                        )}
                      </div>

                    <div className="bg-slate-950 p-4 rounded-xl border border-slate-850 mt-4 space-y-1.5 font-mono text-xxs">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Auto Generated Final Price:</span>
                        <span className="text-amber-400 font-bold">₹{(pPrice - pDiscountPrice).toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Estimated Gross Margin:</span>
                        <span className={pPrice - pDiscountPrice - pCostPrice > 0 ? "text-emerald-400 font-bold" : "text-rose-400"}>
                          ₹{(pPrice - pDiscountPrice - pCostPrice).toLocaleString('en-IN')} ({
                            pPrice - pDiscountPrice > 0 
                              ? Math.round(((pPrice - pDiscountPrice - pCostPrice) / (pPrice - pDiscountPrice)) * 100) 
                              : 0
                          }%)
                        </span>
                      </div>
                    </div>

                    {(pCategory === 'Photo Frame' || pCategory === 'LED Frame' || pCategory === 'Canvas' || (pVariants && pVariants.length > 0)) && (
                      <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="text-xxs font-bold text-amber-400 uppercase font-mono">
                            Frame Sizes &amp; Dynamic Pricing
                          </p>
                          <p className="text-[11px] text-slate-300 mt-0.5">
                            {pVariants && pVariants.length > 0
                              ? `${pVariants.filter(v => v.status === 'Active').length} size option(s) active. Customer price updates automatically when size changes.`
                              : 'Set different prices for 8×10, 10×12, 12×8, 12×18, 16×20, 20×24, 24×36 Inch frame sizes.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPDrawerTab('variants')}
                          className="px-3 py-2 bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold rounded-lg text-[10px] uppercase font-mono tracking-wider shrink-0 transition-colors"
                        >
                          Manage Sizes &amp; Prices →
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="space-y-4 bg-slate-950/30 p-5 rounded-2xl border border-slate-850/80">
                    <h4 className="font-bold text-white text-xs uppercase tracking-wider border-b border-slate-850 pb-2 mb-3 text-indigo-400">📦 Inventory Controller</h4>

                    <div className="flex items-center gap-2.5 p-3 bg-slate-950 rounded-xl border border-slate-850">
                      <input 
                        type="checkbox" 
                        id="trackInventory" 
                        checked={pTrackInventory} 
                        onChange={(e) => setPTrackInventory(e.target.checked)} 
                        className="h-4 w-4 rounded bg-slate-950 accent-amber-400 cursor-pointer" 
                      />
                      <label htmlFor="trackInventory" className="text-slate-300 font-bold cursor-pointer text-xxs select-none">
                        Track Stock levels for this product in Firestore
                      </label>
                    </div>

                    {pTrackInventory && (
                      <div className="space-y-4 animate-fade-in pt-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div className="sm:col-span-2 space-y-1.5">
                            <label className="text-slate-400 font-semibold">Stock Level (Units) <span className="text-amber-500">*</span></label>
                            <input 
                              type="number" 
                              required 
                              value={pStock} 
                              onChange={(e) => setPStock(Number(e.target.value))} 
                              className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" 
                            />
                          </div>
                          
                          <div className="space-y-1.5">
                            <label className="text-slate-400 font-semibold">Unit Type</label>
                            <select 
                              value={pUnit} 
                              onChange={(e) => setPUnit(e.target.value as any)} 
                              className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none text-xs"
                            >
                              <option value="Piece">Piece</option>
                              <option value="Pack">Pack</option>
                              <option value="Box">Box</option>
                              <option value="Set">Set</option>
                            </select>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-slate-400 font-semibold">Minimum Stock Alert Threshold</label>
                          <input 
                            type="number" 
                            value={pMinStock} 
                            onChange={(e) => setPMinStock(Number(e.target.value))} 
                            className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" 
                            placeholder="Defaults to 5 units"
                          />
                          <p className="text-xxs text-slate-500">Triggers 'Low Stock' warnings inside the shop dashboard once stock drops below this value.</p>
                        </div>
                      </div>
                    )}

                    <div className="space-y-3 pt-4 border-t border-slate-850">
                      <span className="text-xxs text-slate-500 uppercase font-mono tracking-wider">Store Badges & Promotional Labels</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xxs font-mono text-slate-400">
                        {[
                          { id: 'featured', label: '★ Featured', val: pLabelFeatured, set: setPLabelFeatured },
                          { id: 'bestSeller', label: 'Best Seller', val: pLabelBestSeller, set: setPLabelBestSeller },
                          { id: 'trending', label: '🔥 Trending', val: pLabelTrending, set: setPLabelTrending },
                          { id: 'newArrival', label: '✨ New Arrival', val: pLabelNewArrival, set: setPLabelNewArrival },
                          { id: 'hotDeal', label: '⚡ Hot Deal', val: pLabelHotDeal, set: setPLabelHotDeal },
                          { id: 'limitedStock', label: '⏳ Limited Stock', val: pLabelLimitedStock, set: setPLabelLimitedStock },
                        ].map(badge => (
                          <label key={badge.id} className="flex items-center gap-2 p-2 bg-slate-950/40 rounded-xl border border-slate-850/60 cursor-pointer select-none hover:bg-slate-950 transition-all">
                            <input 
                              type="checkbox" 
                              checked={badge.val} 
                              onChange={(e) => badge.set(e.target.checked)} 
                              className="accent-amber-400" 
                            />
                            <span>{badge.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: CUSTOMIZATION */}
              {pDrawerTab === 'customization' && (
                <div className="space-y-6 animate-fade-in text-slate-300 bg-slate-950/30 p-6 rounded-2xl border border-slate-850">
                  <div>
                    <h4 className="font-bold text-white text-xs uppercase tracking-wider mb-1 text-emerald-400">🎨 Printing Press Customization Options</h4>
                    <p className="text-xxs text-slate-500">Configure personalization fields required from clients before checkout (e.g. customized names, photos, date printing).</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-3.5">
                      <div className="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-850">
                        <div className="space-y-0.5">
                          <span className="font-bold text-white text-xxs">Customer Photo Upload</span>
                          <p className="text-slate-500 text-[10px]">Require customer to supply a JPEG/PNG photo.</p>
                        </div>
                        <input 
                          type="checkbox" 
                          checked={pCustPhotoRequired} 
                          onChange={(e) => setPCustPhotoRequired(e.target.checked)} 
                          className="h-4 w-4 bg-slate-950 accent-amber-400 cursor-pointer" 
                        />
                      </div>

                      <div className="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-850">
                        <div className="space-y-0.5">
                          <span className="font-bold text-white text-xxs">Customer Name Printing</span>
                          <p className="text-slate-500 text-[10px]">Provide input textbox for dedicated name printing.</p>
                        </div>
                        <input 
                          type="checkbox" 
                          checked={pCustNamePrinting} 
                          onChange={(e) => setPCustNamePrinting(e.target.checked)} 
                          className="h-4 w-4 bg-slate-950 accent-amber-400 cursor-pointer" 
                        />
                      </div>

                      <div className="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-850">
                        <div className="space-y-0.5">
                          <span className="font-bold text-white text-xxs">Custom Message Box</span>
                          <p className="text-slate-500 text-[10px]">Provide rich text input for wishes or custom quotes.</p>
                        </div>
                        <input 
                          type="checkbox" 
                          checked={pCustText} 
                          onChange={(e) => setPCustText(e.target.checked)} 
                          className="h-4 w-4 bg-slate-950 accent-amber-400 cursor-pointer" 
                        />
                      </div>
                    </div>

                    <div className="space-y-3.5">
                      <div className="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-850">
                        <div className="space-y-0.5">
                          <span className="font-bold text-white text-xxs">Special Anniversary Date</span>
                          <p className="text-slate-500 text-[10px]">Allow choosing date (e.g. birthday/anniversary calendars).</p>
                        </div>
                        <input 
                          type="checkbox" 
                          checked={pCustDatePrinting} 
                          onChange={(e) => setPCustDatePrinting(e.target.checked)} 
                          className="h-4 w-4 bg-slate-950 accent-amber-400 cursor-pointer" 
                        />
                      </div>

                      <div className="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-850">
                        <div className="space-y-0.5">
                          <span className="font-bold text-white text-xxs">Design File Upload option</span>
                          <p className="text-slate-500 text-[10px]">Allow graphic designers to upload .AI, .PSD, .CDR, .PDF print files.</p>
                        </div>
                        <input 
                          type="checkbox" 
                          checked={pCustUploadDesign} 
                          onChange={(e) => setPCustUploadDesign(e.target.checked)} 
                          className="h-4 w-4 bg-slate-950 accent-amber-400 cursor-pointer" 
                        />
                      </div>

                      <div className="p-3 bg-amber-400/5 border border-amber-400/10 rounded-xl">
                        <p className="text-xxs text-amber-500 font-mono">
                          ℹ️ Personalization fields are rendered dynamically on the Customer Store Portal. Submitted design assets are safely cataloged into the checkout order package.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: FRAME SIZES & VARIANTS */}
              {pDrawerTab === 'variants' && (
                <div className="space-y-6 animate-fade-in bg-slate-950/30 p-6 rounded-2xl border border-slate-850">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-850 pb-3">
                    <div>
                      <h4 className="font-bold text-white text-xs uppercase tracking-wider text-amber-500">🖼 Frame Sizes &amp; Dynamic Pricing Registry</h4>
                      <p className="text-xxs text-slate-400 mt-0.5">
                        Configure Frame Sizes with separate prices. Selecting a size in the Store automatically updates the product&apos;s main price, cart, checkout, and invoice.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const existing = pVariants || [];
                        const existingLower = new Set(existing.map((v) => v.name.trim().toLowerCase()));
                        const additions = STANDARD_FRAME_SIZES
                          .filter((sz) => !existingLower.has(sz.name.toLowerCase()))
                          .map((sz, idx) => ({
                            id: `var_${Date.now()}_${idx}`,
                            name: sz.name,
                            sku: `SKU-${sz.name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
                            price: sz.defaultPrice,
                            stock: Math.max(1, Number(pStock) || 10),
                            image: pImage || '',
                            status: 'Active' as const
                          }));
                        if (additions.length === 0) {
                          alert('All standard frame sizes are already listed below. You can edit their prices directly in the table.');
                          return;
                        }
                        setPVariants([...existing, ...additions]);
                      }}
                      className="px-3 py-2 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded-xl text-[10px] font-bold font-mono uppercase tracking-wider shrink-0 transition-colors"
                    >
                      + Load Standard Frame Sizes
                    </button>
                  </div>

                  {/* Add Size / Variant Form Row */}
                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-850/60 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xxs font-bold text-slate-300 font-mono block">Add Size / Custom Variant</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] text-slate-500 font-mono">Quick Sizes:</span>
                        {STANDARD_FRAME_SIZES.map((sz) => {
                          const alreadyAdded = (pVariants || []).some(
                            (v) => v.name.trim().toLowerCase() === sz.name.toLowerCase()
                          );
                          return (
                            <button
                              key={sz.name}
                              type="button"
                              onClick={() => {
                                setNewVarName(sz.name);
                                if (!newVarPrice) setNewVarPrice(String(sz.defaultPrice));
                              }}
                              className={`px-2 py-0.5 rounded border text-[10px] font-mono transition-colors ${
                                alreadyAdded
                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                  : 'bg-slate-900 hover:bg-slate-800 text-amber-400 hover:text-amber-300 border-slate-800'
                              }`}
                            >
                              {sz.name}{alreadyAdded ? ' ✓' : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                      <input 
                        type="text" 
                        value={newVarName}
                        onChange={(e) => setNewVarName(e.target.value)}
                        placeholder="Size (e.g. 12×18 Inch)" 
                        className="bg-slate-900 border border-slate-800 text-xxs p-2 rounded outline-none text-slate-100 focus:border-amber-400/50" 
                      />
                      <input 
                        type="text" 
                        value={newVarSku}
                        onChange={(e) => setNewVarSku(e.target.value)}
                        placeholder="SKU (Optional)" 
                        className="bg-slate-900 border border-slate-800 text-xxs p-2 rounded outline-none text-slate-100 focus:border-amber-400/50" 
                      />
                      <input 
                        type="number" 
                        min="1"
                        value={newVarPrice}
                        onChange={(e) => setNewVarPrice(e.target.value)}
                        placeholder="Price (₹) *" 
                        className="bg-slate-900 border border-slate-800 text-xxs p-2 rounded outline-none text-slate-100 focus:border-amber-400/50" 
                      />
                      <input 
                        type="number" 
                        min="0"
                        value={newVarDiscountPrice}
                        onChange={(e) => setNewVarDiscountPrice(e.target.value)}
                        placeholder="Offer Price (Opt. ₹)" 
                        className="bg-slate-900 border border-slate-800 text-xxs p-2 rounded outline-none text-slate-100 focus:border-amber-400/50" 
                      />
                      <input 
                        type="number" 
                        min="0"
                        value={newVarStock}
                        onChange={(e) => setNewVarStock(e.target.value)}
                        placeholder="Stock qty" 
                        className="bg-slate-900 border border-slate-800 text-xxs p-2 rounded outline-none text-slate-100 focus:border-amber-400/50" 
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const trimmedName = newVarName.trim();
                          const parsedPrice = Number(newVarPrice);
                          const parsedOffer = newVarDiscountPrice ? Number(newVarDiscountPrice) : 0;
                          const parsedStock = newVarStock === '' ? 10 : Math.max(0, Number(newVarStock));

                          if (!trimmedName || !parsedPrice || parsedPrice <= 0) {
                            alert('Please enter a Frame Size / Variant Name and a valid Price (> 0).');
                            return;
                          }
                          if (parsedOffer > 0 && parsedOffer >= parsedPrice) {
                            alert('Offer Price must be lower than the Regular Price (or leave Offer Price blank).');
                            return;
                          }

                          const newVar: NonNullable<ProductItem['variants']>[number] = {
                            id: `var_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
                            name: trimmedName,
                            sku: newVarSku.trim() || `SKU-VAR-${Math.floor(1000 + Math.random() * 9000)}`,
                            price: parsedPrice,
                            ...(parsedOffer > 0 && parsedOffer < parsedPrice ? { discountPrice: parsedOffer } : {}),
                            stock: parsedStock,
                            image: pImage || '',
                            status: 'Active' as const
                          };

                          setPVariants([...(pVariants || []), newVar]);
                          setNewVarName('');
                          setNewVarSku('');
                          setNewVarPrice('');
                          setNewVarDiscountPrice('');
                          setNewVarStock('10');
                        }}
                        className="bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold text-xxs rounded py-2 transition-colors uppercase font-mono tracking-wider"
                      >
                        + Add Size
                      </button>
                    </div>
                  </div>

                  {/* Inline-Editable Variants List Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xxs font-mono">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2 pr-2">Frame Size / Variant Name</th>
                          <th className="py-2 pr-2">SKU</th>
                          <th className="py-2 pr-2">Price (₹)</th>
                          <th className="py-2 pr-2">Offer Price (₹)</th>
                          <th className="py-2 pr-2">Stock</th>
                          <th className="py-2 pr-2">Status</th>
                          <th className="py-2 text-right">Delete</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900">
                        {!pVariants || pVariants.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-5 text-center text-slate-500 italic">
                              No size variants added. Products without size variants continue using the single baseline price from Tab 2.
                            </td>
                          </tr>
                        ) : (
                          pVariants.map((v) => (
                            <tr key={v.id} className="hover:bg-slate-950/40 text-slate-300">
                              <td className="py-2 pr-2">
                                <input
                                  type="text"
                                  value={v.name}
                                  onChange={(e) =>
                                    setPVariants(
                                      pVariants.map((x) => (x.id === v.id ? { ...x, name: e.target.value } : x))
                                    )
                                  }
                                  className="w-full min-w-[115px] bg-slate-900 border border-slate-800 rounded px-2 py-1 text-white font-bold outline-none focus:border-amber-400/50"
                                />
                              </td>
                              <td className="py-2 pr-2">
                                <input
                                  type="text"
                                  value={v.sku || ''}
                                  onChange={(e) =>
                                    setPVariants(
                                      pVariants.map((x) => (x.id === v.id ? { ...x, sku: e.target.value } : x))
                                    )
                                  }
                                  className="w-28 bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-300 outline-none focus:border-amber-400/50"
                                />
                              </td>
                              <td className="py-2 pr-2">
                                <input
                                  type="number"
                                  min="0"
                                  value={v.price}
                                  onChange={(e) =>
                                    setPVariants(
                                      pVariants.map((x) =>
                                        x.id === v.id ? { ...x, price: Math.max(0, Number(e.target.value) || 0) } : x
                                      )
                                    )
                                  }
                                  className="w-24 bg-slate-900 border border-slate-800 rounded px-2 py-1 text-emerald-400 font-bold outline-none focus:border-amber-400/50"
                                />
                              </td>
                              <td className="py-2 pr-2">
                                <input
                                  type="number"
                                  min="0"
                                  placeholder="Optional"
                                  value={v.discountPrice ?? ''}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    setPVariants(
                                      pVariants.map((x) => {
                                        if (x.id !== v.id) return x;
                                        if (raw === '' || Number(raw) <= 0) {
                                          const { discountPrice: _omit, ...rest } = x;
                                          return rest;
                                        }
                                        return { ...x, discountPrice: Number(raw) };
                                      })
                                    );
                                  }}
                                  className="w-24 bg-slate-900 border border-slate-800 rounded px-2 py-1 text-amber-400 font-bold outline-none focus:border-amber-400/50"
                                />
                              </td>
                              <td className="py-2 pr-2">
                                <input
                                  type="number"
                                  min="0"
                                  value={v.stock}
                                  onChange={(e) =>
                                    setPVariants(
                                      pVariants.map((x) =>
                                        x.id === v.id ? { ...x, stock: Math.max(0, Number(e.target.value) || 0) } : x
                                      )
                                    )
                                  }
                                  className="w-20 bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 outline-none focus:border-amber-400/50"
                                />
                              </td>
                              <td className="py-2 pr-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPVariants(
                                      pVariants.map((x) =>
                                        x.id === v.id
                                          ? { ...x, status: x.status === 'Active' ? 'Inactive' : 'Active' }
                                          : x
                                      )
                                    )
                                  }
                                  className={`px-2 py-1 rounded text-[9px] font-extrabold cursor-pointer transition-colors ${
                                    v.status === 'Active'
                                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                                  }`}
                                >
                                  {v.status}
                                </button>
                              </td>
                              <td className="py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => setPVariants(pVariants.filter(x => x.id !== v.id))}
                                  className="p-1.5 hover:bg-rose-500/10 rounded text-rose-400"
                                  title="Delete size"
                                >
                                  ✕
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 5: LOGISTICS */}
              {pDrawerTab === 'delivery' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fade-in bg-slate-950/30 p-4 sm:p-6 rounded-2xl border border-slate-850 text-slate-300">
                  <div className="space-y-4">
                    <h4 className="font-bold text-white text-xs uppercase tracking-wider border-b border-slate-850 pb-2 text-amber-500">🚚 Fulfillment Details</h4>
                    
                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">Standard Shipping Time</label>
                      <select 
                        value={pDeliveryTime} 
                        onChange={(e) => setPDeliveryTime(e.target.value as any)} 
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"
                      >
                        <option value="1 Day">1 Day Express Dispatch</option>
                        <option value="2 Days">2 Days Normal Dispatch</option>
                        <option value="3 Days">3 Days Standard Dispatch</option>
                        <option value="5 Days">5 Days Custom Print Timeline</option>
                        <option value="Custom">Custom Order Queue</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Weight (Grams / Kg)</label>
                        <input 
                          type="number" 
                          value={pShippingWeight} 
                          onChange={(e) => setPShippingWeight(Number(e.target.value))} 
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" 
                          placeholder="e.g. 500" 
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-400 font-semibold">Barcode Value</label>
                        <input 
                          type="text" 
                          value={pBarcode} 
                          onChange={(e) => setPBarcode(e.target.value)} 
                          className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" 
                          placeholder="e.g. 89012345678" 
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <h4 className="font-bold text-white text-xs uppercase tracking-wider border-b border-slate-850 pb-2 text-indigo-400">💰 Delivery Fees</h4>

                    <div className="flex items-center gap-2.5 p-3 bg-slate-950 rounded-xl border border-slate-850">
                      <input 
                        type="checkbox" 
                        id="enableShipping" 
                        checked={pEnableShipping} 
                        onChange={(e) => setPEnableShipping(e.target.checked)} 
                        className="h-4 w-4 bg-slate-950 accent-amber-400 cursor-pointer rounded" 
                      />
                      <label htmlFor="enableShipping" className="text-slate-300 font-bold cursor-pointer text-xxs select-none">
                        Enable Shipping / Delivery Charges for this product
                      </label>
                    </div>

                    {pEnableShipping && (
                      <div className="space-y-4 animate-fade-in pl-2 border-l border-slate-800">
                        <div className="flex items-center gap-2.5 p-3 bg-slate-950 rounded-xl border border-slate-850">
                          <input 
                            type="checkbox" 
                            id="freeShipping" 
                            checked={pFreeShipping} 
                            onChange={(e) => setPFreeShipping(e.target.checked)} 
                            className="h-4 w-4 bg-slate-950 accent-amber-400 cursor-pointer" 
                          />
                          <label htmlFor="freeShipping" className="text-slate-300 font-bold cursor-pointer text-xxs select-none">
                            Offer Free Shipping on this product
                          </label>
                        </div>

                        {!pFreeShipping && (
                          <div className="space-y-1.5 animate-fade-in">
                            <label className="text-slate-400 font-semibold">Custom Shipping Charge (INR) [If 0, uses global delivery charge]</label>
                            <input 
                              type="number" 
                              value={pShippingCharge} 
                              onChange={(e) => setPShippingCharge(Number(e.target.value))} 
                              className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" 
                              placeholder="e.g. 150" 
                            />
                            <p className="text-xxs text-slate-500">This flat rate will be added directly at checkout to the client's cart total. If 0, it falls back to the global/default delivery charge.</p>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="p-3 bg-slate-950 rounded-xl border border-slate-850/60 font-mono text-[10px] text-slate-400">
                      <p>🔹 Barcode generated automatically on save if left blank.</p>
                      <p>🔹 Barcode and shipping weights assist with automated logistics plugins (e.g. Shiprocket, Delhivery).</p>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 6: SEO */}
              {pDrawerTab === 'seo' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fade-in bg-slate-950/30 p-4 sm:p-6 rounded-2xl border border-slate-850 text-slate-300">
                  <div className="space-y-4">
                    <h4 className="font-bold text-white text-xs uppercase tracking-wider border-b border-slate-850 pb-2 text-amber-500">🔍 Google Search Snippet (SEO)</h4>
                    
                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold flex justify-between">
                        <span>Meta Title</span>
                        <span className="text-xxs text-slate-500">{pMetaTitle.length}/60 chars</span>
                      </label>
                      <input 
                        type="text" 
                        value={pMetaTitle} 
                        onChange={(e) => setPMetaTitle(e.target.value)} 
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" 
                        placeholder="Google Search Heading..." 
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold flex justify-between">
                        <span>Meta Description</span>
                        <span className="text-xxs text-slate-500">{pMetaDescription.length}/160 chars</span>
                      </label>
                      <textarea 
                        rows={3} 
                        value={pMetaDescription} 
                        onChange={(e) => setPMetaDescription(e.target.value)} 
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none text-xxs" 
                        placeholder="Search snippet description that appears below search engines..."
                      ></textarea>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-slate-400 font-semibold">URL Slug (Permalinks)</label>
                      <input 
                        type="text" 
                        value={pSlug} 
                        onChange={(e) => setPSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'))} 
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none font-mono" 
                        placeholder="e.g. custom-led-frame" 
                      />
                    </div>
                  </div>

                  <div className="space-y-4 bg-slate-950 p-5 rounded-xl border border-slate-850">
                    <span className="text-xxs text-slate-500 uppercase font-mono tracking-wider">Meta Preview Simulation</span>
                    <div className="space-y-1">
                      <span className="text-[11px] text-indigo-400 hover:underline cursor-pointer block truncate font-sans">
                        {window.location.origin}/store/{pSlug || 'product-slug'}
                      </span>
                      <h4 className="text-sm text-sky-400 font-medium font-sans hover:underline cursor-pointer leading-tight">
                        {pMetaTitle || `${pTitle || 'Product Name'} | Shiv Studio`}
                      </h4>
                      <p className="text-slate-400 text-xxs leading-snug font-sans">
                        {pMetaDescription || 'Configure dynamic meta tags to make this printing press merchandise product highly discoverable on search engines.'}
                      </p>
                    </div>

                    {pQrCode && (
                      <div className="pt-4 border-t border-slate-850 flex items-center gap-3">
                        <StudioImage 
                          src={pQrCode} 
                          fallback=""
                          alt="Dynamic QR Code" 
                          className="h-16 w-16 bg-white p-1 rounded-lg" 
                        />
                        <div className="space-y-0.5">
                          <span className="font-mono text-[10px] text-slate-300 block font-bold">Dynamic QR Code</span>
                          <p className="text-slate-500 text-[9px] leading-tight">Automatically generated scan-to-order QR code that points to this product page.</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 7: LIVE INTERACTIVE PREVIEW */}
              {pDrawerTab === 'preview' && (
                <div className="animate-fade-in bg-slate-950/40 p-4 sm:p-6 rounded-2xl border border-slate-850 space-y-6">
                  <span className="text-xxs text-slate-500 uppercase font-mono tracking-wider block">Live Interactive Layout Previews</span>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* Card grid preview */}
                    <div className="space-y-2">
                      <span className="text-[10px] font-mono text-slate-400">1. Shop Grid Card View</span>
                      <div className="max-w-xs bg-slate-900 border border-slate-800 p-4 rounded-3xl flex flex-col justify-between shadow-xl">
                        <div>
                          <div className="relative aspect-square rounded-2xl overflow-hidden bg-slate-950">
                            <StudioImage 
                              src={pImage || (pImages && pImages[0]) || ''} 
                              fallback={STUDIO_IMAGES.luxuryAlbumFrame}
                              alt="Cover Preview" 
                              className="w-full h-full object-cover" 
                            />
                            <div className="absolute top-2 left-2 flex flex-col gap-1 z-10">
                              {pLabelFeatured && <span className="px-1.5 py-0.5 bg-amber-400 text-slate-950 font-extrabold text-[8px] rounded uppercase">★ Featured</span>}
                              {pLabelBestSeller && <span className="px-1.5 py-0.5 bg-indigo-500 text-white font-extrabold text-[8px] rounded uppercase">Best Seller</span>}
                              {pLabelTrending && <span className="px-1.5 py-0.5 bg-rose-500 text-white font-extrabold text-[8px] rounded uppercase">Trending</span>}
                            </div>
                            <span className="absolute bottom-2 right-2 bg-slate-950/80 px-2 py-0.5 rounded text-[9px] text-slate-300 font-mono">
                              {pUnit || 'Piece'}
                            </span>
                          </div>

                          <div className="mt-4 space-y-1.5">
                            <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-indigo-400 px-1.5 py-0.5 rounded bg-indigo-500/10">
                              {pCategory}
                            </span>
                            <h4 className="font-bold text-white text-xs truncate mt-1">{pTitle || 'Awesome Product Spec'}</h4>
                            <p className="text-slate-400 text-[10px] line-clamp-1">{pShortDescription || 'No short description provided.'}</p>
                            
                            <div className="flex items-baseline gap-1.5 pt-1">
                              <span className="text-xs text-white font-extrabold font-mono">₹{(pPrice - pDiscountPrice).toLocaleString('en-IN')}</span>
                              {pDiscountPrice > 0 && <span className="text-slate-500 line-through text-[10px]">₹{pPrice}</span>}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Specifications List Preview */}
                    <div className="space-y-4 text-slate-300">
                      <div>
                        <span className="text-[10px] font-mono text-slate-400">2. Customer Detail specifications</span>
                        <h4 className="text-sm font-extrabold text-white mt-1">{pTitle || 'Awesome Product Title'}</h4>
                        <p className="text-xxs text-slate-400 mt-1">{pDescription || 'No description provided.'}</p>
                      </div>

                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-850 space-y-2">
                        <span className="text-xxs font-bold text-slate-300 block font-mono uppercase tracking-wider">Specifications Checklist</span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xxs font-mono text-slate-400">
                          {pSpecMaterial && <div><span className="text-slate-600">Material:</span> <span className="text-slate-300">{pSpecMaterial}</span></div>}
                          {pSpecSize && <div><span className="text-slate-600">Size:</span> <span className="text-slate-300">{pSpecSize}</span></div>}
                          {pSpecWeight && <div><span className="text-slate-600">Weight:</span> <span className="text-slate-300">{pSpecWeight}</span></div>}
                          {pSpecColor && <div><span className="text-slate-600">Color:</span> <span className="text-slate-300">{pSpecColor}</span></div>}
                          {pSpecFinish && <div><span className="text-slate-600">Finish:</span> <span className="text-slate-300">{pSpecFinish}</span></div>}
                          {pSpecWarranty && <div><span className="text-slate-600">Warranty:</span> <span className="text-slate-300">{pSpecWarranty}</span></div>}
                        </div>
                      </div>

                      {pVariants && pVariants.length > 0 && (() => {
                        const activePreviewVars = pVariants.filter(v => v.status === 'Active');
                        const selectedPreviewVar =
                          activePreviewVars.find(v => v.id === previewSelectedVariantId) || activePreviewVars[0];
                        const effectivePreviewPrice = selectedPreviewVar
                          ? (selectedPreviewVar.discountPrice && selectedPreviewVar.discountPrice > 0
                              ? selectedPreviewVar.discountPrice
                              : selectedPreviewVar.price)
                          : (pPrice - pDiscountPrice);

                        return (
                          <div className="space-y-2.5 bg-slate-950 p-3.5 rounded-xl border border-amber-500/20">
                            <div className="flex items-center justify-between">
                              <span className="text-xxs text-slate-400 font-mono uppercase">Interactive Size Selector Preview:</span>
                              <span className="text-sm font-extrabold text-amber-400 font-mono">
                                ₹{effectivePreviewPrice.toLocaleString('en-IN')}
                              </span>
                            </div>
                            {activePreviewVars.length > 0 && (
                              <select
                                value={selectedPreviewVar?.id || ''}
                                onChange={(e) => setPreviewSelectedVariantId(e.target.value)}
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                              >
                                {activePreviewVars.map(v => {
                                  const vp = v.discountPrice && v.discountPrice > 0 ? v.discountPrice : v.price;
                                  return (
                                    <option key={v.id} value={v.id}>
                                      {v.name} — ₹{vp.toLocaleString('en-IN')}
                                    </option>
                                  );
                                })}
                              </select>
                            )}
                            <div className="flex flex-wrap gap-1.5">
                              {pVariants.map(v => {
                                const vp = v.discountPrice && v.discountPrice > 0 ? v.discountPrice : v.price;
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    onClick={() => setPreviewSelectedVariantId(v.id)}
                                    className={`text-xxs px-2 py-1 rounded-lg font-mono border transition-colors ${
                                      selectedPreviewVar?.id === v.id
                                        ? 'bg-amber-400/15 border-amber-400 text-amber-300 font-bold'
                                        : 'bg-slate-900 border-slate-800 text-slate-300'
                                    }`}
                                  >
                                    {v.name} (₹{vp.toLocaleString('en-IN')})
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              )}

              {/* Action Buttons: Spans full width */}
              <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-4 border-t border-slate-800 font-mono text-xxs uppercase tracking-wider font-extrabold">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">Auto Generated Final Price:</span>
                  <span className="text-sm font-bold text-amber-400">₹{(pPrice - pDiscountPrice).toLocaleString('en-IN')}</span>
                  {pDiscountPrice > 0 && (
                    <span className="text-xxs font-semibold text-emerald-400">({Math.round((pDiscountPrice / pPrice)*100)}% Discount)</span>
                  )}
                </div>

                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
                  <button 
                    type="button" 
                    disabled={isSavingProduct}
                    onClick={() => setShowProductModal(false)}
                    className="w-full sm:w-auto px-4 py-3 bg-slate-950 hover:bg-slate-850 text-slate-300 rounded-xl transition-all disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button 
                    type="button" 
                    disabled={isSavingProduct}
                    onClick={handleSaveProductAndAddAnother}
                    className="w-full sm:w-auto px-4 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-all disabled:opacity-50 flex items-center justify-center gap-2 font-bold"
                  >
                    {isSavingProduct && <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />}
                    <span>{isSavingProduct ? 'Saving...' : 'Save & Add Another'}</span>
                  </button>
                  <button 
                    type="submit" 
                    disabled={isSavingProduct}
                    className="w-full sm:w-auto px-6 py-3 bg-amber-400 hover:bg-amber-500 text-slate-950 rounded-xl transition-all shadow-lg disabled:opacity-50 flex items-center justify-center gap-2 font-bold"
                  >
                    {isSavingProduct && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-950" />}
                    <span>{isSavingProduct ? 'Saving Product...' : 'Save Specifications'}</span>
                  </button>
                </div>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Service Modal */}
      {showServiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md">
          <div className="relative w-full md:max-w-4xl bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 md:p-8 text-white text-xs font-sans max-h-[95vh] overflow-y-auto">
            <button onClick={() => setShowServiceModal(false)} className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white">✕</button>
            <h3 className="text-sm font-bold uppercase tracking-wider mb-6 text-amber-500 pr-8">
              {editingService ? 'Edit Catalog Service' : 'Add Studio Service'}
            </h3>
            <form onSubmit={handleSaveService} className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column */}
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Service Title</label>
                  <input type="text" required value={sTitle} onChange={(e) => setSTitle(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" placeholder="e.g. Wedding Photography" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-semibold">Service Category</label>
                    <select value={sCategory} onChange={(e) => setSCategory(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none">
                      <option value="Photography">Photography</option>
                      <option value="Videography">Videography</option>
                      <option value="Printing">Printing Press</option>
                      <option value="Design">Design</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-semibold">Starting Price (INR)</label>
                    <input type="number" required value={sPrice} onChange={(e) => setSPrice(Number(e.target.value))} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">URL Slug (e.g. wedding-photography)</label>
                  <input type="text" value={sSlug} onChange={(e) => setSSlug(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none font-mono" placeholder="Auto-generated if blank" />
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Short Card Summary</label>
                  <input type="text" value={sShortDescription} onChange={(e) => setSShortDescription(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" placeholder="1-line overview shown on Services cards" />
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Full Service Description</label>
                  <textarea rows={4} required value={sDescription} onChange={(e) => setSDescription(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" placeholder="Describe camera gear, style, coverage..." />
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Deliverables (one item per line)</label>
                  <textarea rows={3} value={sDeliverablesText} onChange={(e) => setSDeliverablesText(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none font-mono text-[11px]" placeholder={'Color-graded high-res photos\nHighlight video reel'} />
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-4">
                <ImageField
                  value={sImage}
                  onChange={setSImage}
                  storagePath="services"
                  label="Cover Image"
                  recommendedSize="Landscape (1200x800)"
                />

                <label className="flex items-center gap-2.5 p-3 bg-slate-950 rounded-xl border border-slate-850 cursor-pointer">
                  <input type="checkbox" checked={sIsPublished} onChange={(e) => setSIsPublished(e.target.checked)} className="accent-amber-400 h-4 w-4" />
                  <span className="font-semibold text-white">Published & Visible on Website</span>
                </label>

                <div className="p-3 bg-slate-950 rounded-xl border border-slate-850 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-slate-300 font-bold text-xxs uppercase tracking-wider">GST Status for Service</span>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-xxs">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input 
                          type="radio" 
                          name="sEnableGstRadio" 
                          checked={sEnableGst === true} 
                          onChange={() => setSEnableGst(true)} 
                          className="accent-amber-400" 
                        />
                        <span className="text-emerald-400 font-bold">Enable GST</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input 
                          type="radio" 
                          name="sEnableGstRadio" 
                          checked={sEnableGst === false} 
                          onChange={() => setSEnableGst(false)} 
                          className="accent-amber-400" 
                        />
                        <span className="text-slate-400 font-bold">Disable GST</span>
                      </label>
                    </div>
                  </div>

                  {sEnableGst && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-850 animate-fade-in">
                      <div className="space-y-1">
                        <label className="text-slate-400 font-semibold text-xxs">GST Slab %</label>
                        <select 
                          value={sGstPercent} 
                          onChange={(e) => setSGstPercent(Number(e.target.value))} 
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-white outline-none text-xs"
                        >
                          <option value="0">0% (Exempt)</option>
                          <option value="5">5% (Utility)</option>
                          <option value="12">12% (Standard)</option>
                          <option value="18">18% (Services/Design)</option>
                          <option value="28">28% (Luxury)</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-slate-400 font-semibold text-xxs">GST Included in Price?</label>
                        <select 
                          value={sGstIncludedInPrice ? 'yes' : 'no'} 
                          onChange={(e) => setSGstIncludedInPrice(e.target.value === 'yes')} 
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-white outline-none text-xs"
                        >
                          <option value="yes">Yes (Tax Inclusive)</option>
                          <option value="no">No (Tax Extra)</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Button */}
              <div className="md:col-span-2 pt-2">
                <button type="submit" disabled={isSavingService} className="w-full py-3.5 bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold rounded-xl text-center text-xs tracking-wider uppercase font-mono">
                  {isSavingService ? 'Saving...' : 'Save Service'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Gallery Modal */}
      {showGalleryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md">
          <div className="relative w-full md:max-w-4xl bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 md:p-8 text-white text-xs font-sans max-h-[95vh] overflow-y-auto">
            <button onClick={() => setShowGalleryModal(false)} className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white">✕</button>
            <h3 className="text-sm font-bold uppercase tracking-wider mb-6 text-amber-500 pr-8">
              {editingGallery ? 'Modify Portfolio Photo' : 'Upload Portfolio Photo'}
            </h3>
            <form onSubmit={handleSaveGallery} className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column */}
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Photo Title</label>
                  <input type="text" required value={gTitle} onChange={(e) => setGTitle(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" placeholder="e.g. Royal Mandap Portrait" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-semibold">Portfolio Category</label>
                    <select value={gCategory} onChange={(e) => setGCategory(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none">
                      <option value="Wedding">Wedding</option>
                      <option value="Pre-Wedding">Pre-Wedding</option>
                      <option value="Engagement">Engagement</option>
                      <option value="Birthday">Birthday</option>
                      <option value="Maternity">Maternity</option>
                      <option value="Baby">Baby</option>
                      <option value="Events">Events</option>
                      <option value="Cinematic Films">Cinematic Films</option>
                      <option value="Album Designs">Album Designs</option>
                    </select>
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <label className="flex items-center gap-2 cursor-pointer py-3 text-slate-300">
                      <input type="checkbox" checked={gIsFeatured} onChange={(e) => setGIsFeatured(e.target.checked)} className="accent-amber-500 h-4 w-4" />
                      <span>Featured on Homepage</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-4">
                <ImageField
                  value={gImageUrl}
                  onChange={setGImageUrl}
                  storagePath="gallery"
                  label="Portfolio Image *"
                  recommendedSize="1200x800 or portrait equivalents"
                />
              </div>

              {/* Action Button */}
              <div className="md:col-span-2 pt-2">
                <button type="submit" disabled={isSavingGallery} className="w-full py-3.5 bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold rounded-xl text-center text-xs tracking-wider uppercase font-mono">
                  {isSavingGallery ? 'Publishing...' : 'Publish Portfolio Photo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Offer Modal */}
      {showOfferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md">
          <div className="relative w-full md:max-w-4xl bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 md:p-8 text-white text-xs font-sans max-h-[95vh] overflow-y-auto">
            <button onClick={() => setShowOfferModal(false)} className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white">✕</button>
            <h3 className="text-sm font-bold uppercase tracking-wider mb-6 text-amber-500 pr-8">
              {editingOffer ? 'Edit Promotion Coupon' : 'Create Campaign Coupon'}
            </h3>
            <form onSubmit={handleSaveOffer} className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-semibold">Coupon Title</label>
                    <input type="text" required value={oTitle} onChange={(e) => setOTitle(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" placeholder="e.g. Diwali Offer" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-semibold">Promo Code</label>
                    <input type="text" required value={oCode} onChange={(e) => setOCode(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" placeholder="DIWALI50" />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Percentage Off</label>
                  <input type="number" required value={oDiscountPercent} onChange={(e) => setODiscountPercent(Number(e.target.value))} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" />
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Description / T&C</label>
                  <textarea rows={4} required value={oDescription} onChange={(e) => setODescription(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" placeholder="e.g. Valid on pre-wedding photo frames orders above 10,000"></textarea>
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-4">
                <ImageField
                  value={oImage}
                  onChange={setOImage}
                  storagePath="offers"
                  label="Illustration / Campaign Cover"
                  recommendedSize="Landscape (800x400)"
                />
              </div>

              {/* Action Button */}
              <div className="md:col-span-2 pt-2">
                <button type="submit" className="w-full py-3.5 bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold rounded-xl text-center text-xs tracking-wider uppercase font-mono">
                  Save Coupon specifications
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Review Modal */}
      {showReviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md">
          <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 md:p-8 text-white text-xs font-sans max-h-[95vh] overflow-y-auto">
            <button onClick={() => setShowReviewModal(false)} className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white">✕</button>
            <h3 className="text-sm font-bold uppercase tracking-wider mb-6 text-amber-500 pr-8">
              {editingReview ? 'Respond to Client Testimonial' : 'Add Verified Client Review'}
            </h3>
            <form onSubmit={handleSaveReview} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Client Name</label>
                  <input type="text" required value={rCustomerName} onChange={(e) => setRCustomerName(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" placeholder="Client Full Name" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Service Category</label>
                  <input type="text" value={rServiceCategory} onChange={(e) => setRServiceCategory(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" placeholder="e.g. Wedding Photography" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Rating (1 to 5)</label>
                  <input type="number" min={1} max={5} required value={rRating} onChange={(e) => setRRating(Number(e.target.value))} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-400 font-semibold">Client Review Comment</label>
                <textarea rows={3} required value={rComment} onChange={(e) => setRComment(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none"></textarea>
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-400 font-semibold">Studio Response Reply</label>
                <textarea rows={2} value={rReply} onChange={(e) => setRReply(e.target.value)} className="w-full bg-slate-950 border border-amber-500/40 rounded-xl px-4 py-3 text-white outline-none" placeholder="Official studio thank-you reply..."></textarea>
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-slate-300">
                <input type="checkbox" checked={rIsPublished} onChange={(e) => setRIsPublished(e.target.checked)} className="accent-amber-400 h-4 w-4" />
                <span>Publish on Homepage Testimonials</span>
              </label>

              <button type="submit" disabled={isSavingReview} className="w-full py-3.5 bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold rounded-xl text-center text-xs tracking-wider uppercase font-mono">
                {isSavingReview ? 'Saving...' : 'Save Review'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Blog Modal */}
      {showBlogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md">
          <div className="relative w-full md:max-w-5xl bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 md:p-8 text-white text-xs font-sans max-h-[95vh] overflow-y-auto">
            <button onClick={() => setShowBlogModal(false)} className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white">✕</button>
            <h3 className="text-sm font-bold uppercase tracking-wider mb-6 text-amber-500 pr-8">
              {editingBlog ? 'Edit Blog Article' : 'Compose Blog Article'}
            </h3>
            <form onSubmit={handleSaveBlog} className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column */}
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Article Title</label>
                  <input type="text" required value={bTitle} onChange={(e) => setBTitle(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" placeholder="e.g. Golden Hour Wedding Portrait Guide" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-semibold">Author Name</label>
                    <input type="text" required value={bAuthor} onChange={(e) => setBAuthor(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-semibold">Category/Topic</label>
                    <select value={bCategory} onChange={(e) => setBCategory(e.target.value as 'Photography' | 'Printing' | 'News')} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none">
                      <option value="Photography">Photography</option>
                      <option value="Printing">Printing</option>
                      <option value="News">News</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Short Summary / Excerpt</label>
                  <textarea rows={2.5} required value={bExcerpt} onChange={(e) => setBExcerpt(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" placeholder="Write a short summary..."></textarea>
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-400 font-semibold">Detailed Article Content (Markdown Supported)</label>
                  <textarea rows={8} required value={bContent} onChange={(e) => setBContent(e.target.value)} className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none" placeholder="Write the complete article body here..."></textarea>
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-4">
                <ImageField
                  value={bImage}
                  onChange={setBImage}
                  storagePath="blog"
                  label="Article Hero Image"
                  recommendedSize="Landscape (1200x800)"
                />
              </div>

              {/* Action Button */}
              <div className="md:col-span-2 pt-2">
                <button type="submit" className="w-full py-3.5 bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold rounded-xl text-center text-xs tracking-wider uppercase font-mono">
                  Publish Blog Post
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

       {/* Team Member Modal */}
      {showTeamModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/95 backdrop-blur-md">
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 text-white text-xs font-sans shadow-2xl max-h-[92vh] overflow-y-auto">
            <button 
              type="button" 
              onClick={() => setShowTeamModal(false)} 
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white"
            >
              ✕
            </button>
            <h3 className="text-sm font-extrabold text-amber-400 uppercase tracking-wider font-mono mb-4 pr-8">
              {editingTeamMemberIndex !== null ? '✏️ Edit Studio Team Member' : '➕ Add New Team Member'}
            </h3>
            
            <form 
              onSubmit={(e) => {
                e.preventDefault();
                if (!teamMemberName.trim()) {
                  alert("Name is required");
                  return;
                }
                if (!teamMemberRole.trim()) {
                  alert("Role/Designation is required");
                  return;
                }
                const updatedTeam = [...(settings.team || [])];
                if (editingTeamMemberIndex !== null) {
                  // editing existing member
                  const existingMember = updatedTeam[editingTeamMemberIndex];
                  updatedTeam[editingTeamMemberIndex] = { 
                    ...existingMember, 
                    name: teamMemberName, 
                    role: teamMemberRole 
                  };
                } else {
                  // adding new member
                  const newMember = { 
                    id: `member_${Date.now()}`, 
                    name: teamMemberName, 
                    role: teamMemberRole, 
                    image: '' 
                  };
                  updatedTeam.push(newMember);
                }
                setSettings({ ...settings, team: updatedTeam });
                setShowTeamModal(false);
              }} 
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label className="text-slate-400 font-semibold font-mono text-xxs">Full Name</label>
                <input 
                  type="text" 
                  required 
                  value={teamMemberName} 
                  onChange={(e) => setTeamMemberName(e.target.value)} 
                  className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-400/50" 
                  placeholder="e.g. Ramesh Kumar" 
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-400 font-semibold font-mono text-xxs">Role / Designation</label>
                <input 
                  type="text" 
                  required 
                  value={teamMemberRole} 
                  onChange={(e) => setTeamMemberRole(e.target.value)} 
                  className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-3 text-white outline-none focus:border-amber-400/50" 
                  placeholder="e.g. Lead Cinematographer" 
                />
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3">
                <button 
                  type="button" 
                  onClick={() => setShowTeamModal(false)}
                  className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-white font-extrabold rounded-xl text-center text-xs tracking-wider uppercase font-mono"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="flex-1 py-3 bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold rounded-xl text-center text-xs tracking-wider uppercase font-mono"
                >
                  {editingTeamMemberIndex !== null ? 'Save Changes' : 'Add Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Modal (Detailed History Viewer) */}
      {showCustomerModal && selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md">
          <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 text-white text-xs font-sans max-h-[85vh] overflow-y-auto">
            <button onClick={() => setShowCustomerModal(false)} className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white">✕</button>
            
            <h3 className="text-sm font-bold uppercase tracking-wider mb-4 text-amber-500 border-b border-slate-850 pb-2 pr-8">
              Customer activity history: {selectedUser.fullName}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
              <div>
                <p className="text-slate-500 font-semibold uppercase text-[10px]">Client Email</p>
                <p className="text-white text-xs font-mono">{selectedUser.email}</p>
              </div>
              <div>
                <p className="text-slate-500 font-semibold uppercase text-[10px]">Contact Mobile</p>
                <p className="text-white text-xs">{selectedUser.phone || 'N/A'}</p>
              </div>
            </div>

            <div className="space-y-6">
              {/* Order history */}
              <div className="space-y-2.5">
                <h4 className="font-bold text-white uppercase text-xxs tracking-wider font-mono">Store Product Orders</h4>
                <div className="border border-slate-850 rounded-2xl overflow-x-auto scrollbar-none">
                  <table className="w-full text-left text-[11px] border-collapse min-w-[500px]">
                    <thead>
                      <tr className="bg-slate-950 text-slate-400 font-mono text-[10px] border-b border-slate-850">
                        <th className="p-2">Order ID</th>
                        <th className="p-2">Items</th>
                        <th className="p-2">Paid</th>
                        <th className="p-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850 bg-slate-900/50">
                      {orders.filter(o => o.customerId === selectedUser.uid).length === 0 ? (
                        <tr>
                          <td colSpan={4} className="p-3 text-center text-slate-600 font-mono text-[10px]">No orders logged.</td>
                        </tr>
                      ) : (
                        orders
                          .filter(o => o.customerId === selectedUser.uid)
                          .map(o => (
                            <tr key={o.id} className="text-slate-300">
                              <td className="p-2 font-mono">#{o.id.slice(0, 6).toUpperCase()}</td>
                              <td className="p-2 max-w-[200px] truncate">{o.items.map(it => `${it.productTitle} (x${it.quantity})`).join(', ')}</td>
                              <td className="p-2 font-bold">₹{o.total}</td>
                              <td className="p-2 text-amber-500">{o.status}</td>
                            </tr>
                          ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Booking history */}
              <div className="space-y-2.5">
                <h4 className="font-bold text-white uppercase text-xxs tracking-wider font-mono">Shoot reservation sessions</h4>
                <div className="border border-slate-850 rounded-2xl overflow-x-auto scrollbar-none">
                  <table className="w-full text-left text-[11px] border-collapse min-w-[500px]">
                    <thead>
                      <tr className="bg-slate-950 text-slate-400 font-mono text-[10px] border-b border-slate-850">
                        <th className="p-2">Booking ID</th>
                        <th className="p-2">Service Booked</th>
                        <th className="p-2">Date/Time</th>
                        <th className="p-2">Paid Adv</th>
                        <th className="p-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850 bg-slate-900/50">
                      {bookings.filter(b => b.customerId === selectedUser.uid).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-3 text-center text-slate-600 font-mono text-[10px]">No reservations booked.</td>
                        </tr>
                      ) : (
                        bookings
                          .filter(b => b.customerId === selectedUser.uid)
                          .map(b => (
                            <tr key={b.id} className="text-slate-300">
                              <td className="p-2 font-mono">#{b.id.slice(0, 6).toUpperCase()}</td>
                              <td className="p-2">{b.serviceTitle}</td>
                              <td className="p-2">{b.date} {b.time}</td>
                              <td className="p-2 font-bold">₹{b.advancePaid}</td>
                              <td className="p-2 text-indigo-400">{b.status}</td>
                            </tr>
                          ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAX INVOICE PREVIEW */}
      {selectedDoc && (
        <InvoiceModal
          isOpen={true}
          onClose={() => setSelectedDoc(null)}
          documentData={selectedDoc}
          type={selectedType}
        />
      )}

      {/* ORDER MESSAGE MODAL */}
      {selectedOrderForMessage && isMessageModalOpen && (
        <OrderMessageModal
          isOpen={isMessageModalOpen}
          onClose={() => { setIsMessageModalOpen(false); setSelectedOrderForMessage(null); }}
          order={selectedOrderForMessage}
          currentSenderType="admin"
          currentUserId={currentUser?.uid || 'admin'}
          currentUserName="Shiv Studio Admin"
        />
      )}

      {/* CUSTOM CONFIRMATION DIALOG */}
      {confirmDialog.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 text-white shadow-2xl relative">
            <h3 className="text-sm font-bold uppercase tracking-wider text-rose-500 mb-2">
              ⚠️ {confirmDialog.title || 'Are you sure?'}
            </h3>
            <p className="text-xs text-slate-300 mb-6 leading-relaxed">
              {confirmDialog.message}
            </p>
            <div className="flex justify-end gap-3 font-mono text-xxs font-bold">
              <button
                type="button"
                onClick={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
                className="px-4 py-2 bg-slate-850 hover:bg-slate-800 text-slate-400 rounded-xl transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDialog.onConfirm}
                className="px-4 py-2 bg-rose-500 hover:bg-rose-600 text-white rounded-xl transition-all"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
