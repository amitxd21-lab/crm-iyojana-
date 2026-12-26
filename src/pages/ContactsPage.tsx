import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRightCircle,
  BookUser,
  Camera,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Mail,
  MessageCircle,
  MessageSquarePlus,
  Phone,
  Plus,
  QrCode,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import type { Lead, ProductCategory, Segment, SmartContact, SmartContactCaptureSource } from '@/src/types/crm';
import { PRODUCT_CATEGORIES } from '@/src/types/crm';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
  SemanticStatus,
  Textarea,
} from '@/src/components/ui/primitives';
import { ExcelImportModal } from '@/src/components/import/ExcelImportModal';
import { buildContactVCard, parseVCardText, parseVisitingCardText } from '@/src/lib/contactScanner';
import { formatDateIN, getTodayISO_IST } from '@/src/lib/formatters';
import { cleanIndianMobileDigits } from '@/src/lib/validators';
import { cn } from '@/src/lib/utils';

const DEFAULT_TAGS = ['Prospect', 'HNI Network', 'CA / Partner', 'Corporate', 'Medical / Doctor', 'Event', 'Follow-up'];

export default function ContactsPage() {
  const {
    state,
    activeActor,
    getEmployeeName,
    addContact,
    updateContact,
    deleteContact,
    convertContactToLead,
  } = useCRM();
  const navigate = useNavigate();

  const contacts = state.contacts || [];
  const availableTags = state.settings.contactTags && state.settings.contactTags.length > 0
    ? state.settings.contactTags
    : DEFAULT_TAGS;
  const activeEmployees = state.employees.filter((e) => e.isActive);
  const isReviewer = activeActor.accessRole === 'Reviewer';

  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState('All');
  const [sourceFilter, setSourceFilter] = useState<'All' | SmartContactCaptureSource>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | SmartContact['conversionStatus']>('All');

  const [importOpen, setImportOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrRawInput, setQrRawInput] = useState('');

  // Draft contact form (shared by Manual, OCR, and QR/vCard)
  const [fullName, setFullName] = useState('');
  const [company, setCompany] = useState('');
  const [designation, setDesignation] = useState('');
  const [mobile, setMobile] = useState('');
  const [altMobile, setAltMobile] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [preferredProduct, setPreferredProduct] = useState<ProductCategory>('Mutual Funds');
  const [clientNeed, setClientNeed] = useState('');
  const [tags, setTags] = useState<string[]>(['Prospect']);
  const [captureSource, setCaptureSource] = useState<SmartContactCaptureSource>('Manual');
  const [notes, setNotes] = useState('');
  const [ocrRawText, setOcrRawText] = useState('');
  const [ocrConfidence, setOcrConfidence] = useState<number | undefined>(undefined);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [cardPreviewUrl, setCardPreviewUrl] = useState<string | null>(null);
  const [allowDuplicateOverride, setAllowDuplicateOverride] = useState(false);
  const [saving, setSaving] = useState(false);

  // Convert to Lead modal
  const [convertTarget, setConvertTarget] = useState<SmartContact | null>(null);
  const [convProduct, setConvProduct] = useState<ProductCategory>('Mutual Funds');
  const [convNeed, setConvNeed] = useState('');
  const [convSegment, setConvSegment] = useState<Segment>('Retail');
  const [convPriority, setConvPriority] = useState<Lead['priority']>('Medium');
  const [convOwnerId, setConvOwnerId] = useState<string>(activeActor.employeeId || 'EMP-03');
  const [convFollowUpDate, setConvFollowUpDate] = useState<string>(getTodayISO_IST());
  const [converting, setConverting] = useState(false);

  // Inline note & delete confirmation
  const [noteTargetId, setNoteTargetId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const resetDraft = () => {
    setFullName('');
    setCompany('');
    setDesignation('');
    setMobile('');
    setAltMobile('');
    setEmail('');
    setWebsite('');
    setCity('');
    setAddress('');
    setPreferredProduct('Mutual Funds');
    setClientNeed('');
    setTags(['Prospect']);
    setCaptureSource('Manual');
    setNotes('');
    setOcrRawText('');
    setOcrConfidence(undefined);
    setCardPreviewUrl(null);
    setAllowDuplicateOverride(false);
  };

  const applyParsedFields = (
    parsed: ReturnType<typeof parseVisitingCardText>,
    src: SmartContactCaptureSource,
    raw?: string,
    confidence?: number
  ) => {
    if (parsed.fullName) setFullName(parsed.fullName);
    if (parsed.company) setCompany(parsed.company);
    if (parsed.designation) setDesignation(parsed.designation);
    if (parsed.mobile) setMobile(parsed.mobile);
    if (parsed.altMobile) setAltMobile(parsed.altMobile);
    if (parsed.email) setEmail(parsed.email);
    if (parsed.website) setWebsite(parsed.website);
    if (parsed.city) setCity(parsed.city);
    if (parsed.address) setAddress(parsed.address);
    setCaptureSource(src);
    if (raw !== undefined) setOcrRawText(raw);
    if (confidence !== undefined) setOcrConfidence(confidence);
  };

  const handleCardImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setCardPreviewUrl(objectUrl);
    setOcrRunning(true);
    setOcrProgress(0);
    setCaptureSource('Visiting Card OCR');
    setScannerOpen(true);

    try {
      const tesseract = await import('tesseract.js');
      const worker = await tesseract.createWorker('eng', 1, {
        logger: (m) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            setOcrProgress(Math.round(m.progress * 100));
          }
        },
      });
      const result = await worker.recognize(file);
      await worker.terminate();

      const rawText = result.data.text || '';
      const confidence = Math.round(result.data.confidence || 0);
      const parsed = parseVisitingCardText(rawText);
      applyParsedFields(parsed, 'Visiting Card OCR', rawText, confidence);
      toast.success(`OCR extracted text (${confidence}% confidence). Add what the client needs before saving.`);
    } catch {
      toast.error('OCR scan could not extract text cleanly; please review or type fields manually.');
    } finally {
      setOcrRunning(false);
      e.target.value = '';
    }
  };

  const handleParseQrOrVCard = () => {
    if (!qrRawInput.trim()) {
      toast.error('Paste a vCard, MECARD QR string, or visiting card text first.');
      return;
    }
    const isVCard = /BEGIN:VCARD|^MECARD:/i.test(qrRawInput.trim());
    const parsed = isVCard ? parseVCardText(qrRawInput) : parseVisitingCardText(qrRawInput);
    applyParsedFields(parsed, 'QR / vCard', qrRawInput.trim());
    setQrModalOpen(false);
    setScannerOpen(true);
    toast.success('Parsed card fields into quick capture.');
  };

  const handleVcfFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setQrRawInput(text);
      const parsed = parseVCardText(text);
      applyParsedFields(parsed, 'QR / vCard', text);
      setQrModalOpen(false);
      setScannerOpen(true);
      toast.success(`Loaded "${file.name}" into quick capture.`);
    } catch {
      toast.error('Failed to read .vcf file.');
    } finally {
      e.target.value = '';
    }
  };

  const duplicateMatch = useMemo(() => {
    const cleanPhone = cleanIndianMobileDigits(mobile);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanPhone && !cleanEmail) return null;

    const existingContact = contacts.find((c) => {
      const cPhone = cleanIndianMobileDigits(c.mobile);
      if (cleanPhone.length === 10 && cPhone === cleanPhone) return true;
      if (cleanEmail && c.email && c.email.toLowerCase() === cleanEmail) return true;
      return false;
    });
    if (existingContact) {
      return {
        kind: 'Smart Contact',
        id: existingContact.id,
        name: existingContact.fullName,
      };
    }

    const existingClient = state.clients.find((c) => {
      if (c.isArchived) return false;
      const cPhone = cleanIndianMobileDigits(c.mobile);
      if (cleanPhone.length === 10 && cPhone === cleanPhone) return true;
      if (cleanEmail && c.email.toLowerCase() === cleanEmail) return true;
      return false;
    });
    if (existingClient) {
      return {
        kind: 'Client Master',
        id: existingClient.id,
        name: existingClient.fullName,
      };
    }

    const existingLead = state.leads.find((l) => {
      if (l.isArchived) return false;
      const lPhone = cleanIndianMobileDigits(l.mobile);
      if (cleanPhone.length === 10 && lPhone === cleanPhone) return true;
      if (cleanEmail && l.email.toLowerCase() === cleanEmail) return true;
      return false;
    });
    if (existingLead) {
      return {
        kind: 'Lead Master',
        id: existingLead.id,
        name: existingLead.fullName,
      };
    }

    return null;
  }, [mobile, email, contacts, state.clients, state.leads]);

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReviewer) {
      toast.error('Reviewers cannot create Smart Contacts.');
      return;
    }
    if (!fullName.trim() || !mobile.trim()) {
      toast.error('Full name and mobile number are required.');
      return;
    }
    if (duplicateMatch && !allowDuplicateOverride) {
      toast.error(`Duplicate detected (${duplicateMatch.kind}: ${duplicateMatch.name}). Check override to save anyway.`);
      return;
    }

    setSaving(true);
    try {
      const today = getTodayISO_IST();
      await addContact({
        fullName: fullName.trim(),
        company: company.trim() || undefined,
        designation: designation.trim() || undefined,
        mobile: mobile.trim(),
        altMobile: altMobile.trim() || undefined,
        email: email.trim() || undefined,
        website: website.trim() || undefined,
        city: city.trim() || undefined,
        address: address.trim() || undefined,
        clientNeed: clientNeed.trim() || undefined,
        preferredProduct,
        tags: tags.length > 0 ? tags : ['Prospect'],
        captureSource,
        ocrRawText: ocrRawText.trim() || undefined,
        ocrConfidence,
        interactionHistory: [`${today}: Captured via ${captureSource}${clientNeed.trim() ? ` (${clientNeed.trim()})` : ''}.`],
        notes: notes.trim() || undefined,
        ownerId: activeActor.employeeId || 'EMP-03',
        allowDuplicateOverride: Boolean(duplicateMatch && allowDuplicateOverride),
      });
      toast.success(`Saved "${fullName.trim()}" to Smart Contacts.`);
      resetDraft();
      setScannerOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save contact.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadVcf = (contact: SmartContact) => {
    const vcf = buildContactVCard(contact);
    const blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${contact.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${contact.id}.vcf`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded vCard (.vcf) for ${contact.fullName}.`);
  };

  const handleAddInteractionNote = async (contact: SmartContact) => {
    if (!noteDraft.trim()) return;
    const today = getTodayISO_IST();
    await updateContact({
      ...contact,
      clientNeed: contact.clientNeed || noteDraft.trim(),
      interactionHistory: [
        ...(contact.interactionHistory || []),
        `${today} (${activeActor.name}): ${noteDraft.trim()}`,
      ],
    });
    setNoteDraft('');
    setNoteTargetId(null);
    toast.success('Interaction note saved.');
  };

  const handleConvertToLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertTarget) return;
    setConverting(true);
    try {
      const lead = await convertContactToLead(convertTarget.id, {
        productInterest: convProduct,
        clientNeed: convNeed.trim() || convertTarget.clientNeed,
        segment: convSegment,
        priority: convPriority,
        leadOwnerId: convOwnerId,
        nextFollowUpDate: convFollowUpDate,
      });
      toast.success(`Converted "${convertTarget.fullName}" to Lead ${lead.id}.`);
      setConvertTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Conversion failed.');
    } finally {
      setConverting(false);
    }
  };

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (selectedTag !== 'All' && !(c.tags || []).includes(selectedTag)) return false;
      if (sourceFilter !== 'All' && c.captureSource !== sourceFilter) return false;
      if (statusFilter !== 'All' && c.conversionStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        (c.company || '').toLowerCase().includes(q) ||
        (c.designation || '').toLowerCase().includes(q) ||
        (c.clientNeed || '').toLowerCase().includes(q) ||
        (c.preferredProduct || '').toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.city || '').toLowerCase().includes(q)
      );
    });
  }, [contacts, search, selectedTag, sourceFilter, statusFilter]);

  const summary = useMemo(() => {
    return {
      total: contacts.length,
      contactOnly: contacts.filter((c) => c.conversionStatus === 'Contact Only').length,
      converted: contacts.filter((c) => c.conversionStatus === 'Converted to Lead').length,
      withNeeds: contacts.filter((c) => Boolean(c.clientNeed)).length,
    };
  }, [contacts]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Smart Contacts & Visiting Card Desk"
        subtitle="Intelligence & Admin contact vault — scan visiting cards or import CSV, capture what the client needs, reach out via Call/WhatsApp/Email, and convert to Lead Master."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setImportOpen(true)} disabled={isReviewer}>
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Import CSV/XLSX
            </Button>
            <Button variant="outline" size="sm" onClick={() => setQrModalOpen(true)} disabled={isReviewer}>
              <QrCode className="w-3.5 h-3.5" />
              QR / vCard
            </Button>
            <Button
              variant="accent"
              size="sm"
              disabled={isReviewer}
              onClick={() => {
                if (!scannerOpen) resetDraft();
                setScannerOpen((v) => !v);
              }}
            >
              <Camera className="w-3.5 h-3.5" />
              {scannerOpen ? 'Close Capture Desk' : 'Scan Card / Add Contact'}
            </Button>
          </div>
        }
      />

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3">
          <div className="text-[11px] text-slate-500">Total Contacts</div>
          <div className="text-lg font-bold font-mono-num mt-0.5 text-[#14243A] dark:text-white">
            {summary.total}
          </div>
        </Card>
        <Card className="p-3">
          <div className="text-[11px] text-slate-500">Ready to Contact</div>
          <div className="text-lg font-bold font-mono-num mt-0.5 text-[#2563EB]">
            {summary.contactOnly}
          </div>
        </Card>
        <Card className="p-3">
          <div className="text-[11px] text-slate-500">Needs Captured</div>
          <div className="text-lg font-bold font-mono-num mt-0.5 text-[#12A89D]">
            {summary.withNeeds}
          </div>
        </Card>
        <Card className="p-3">
          <div className="text-[11px] text-slate-500">Moved to Lead Master</div>
          <div className="text-lg font-bold font-mono-num mt-0.5 text-[#16A34A]">
            {summary.converted}
          </div>
        </Card>
      </div>

      {/* Inline Visiting Card OCR & Client Need Capture Desk */}
      {scannerOpen && (
        <Card className="p-4 border-[#12A89D]/50 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-[#14243A] dark:text-white flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-[#12A89D]" />
                Quick Card Scan &amp; Client Requirement Capture
              </h2>
              <p className="text-[11px] text-slate-500">
                Upload a visiting card photo (offline Tesseract OCR) or enter details directly, then note what the client needs.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="Close quick capture"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSaveContact} className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
            {/* Left column: OCR card upload + raw text */}
            <div className="lg:col-span-4 space-y-3">
              <div className="p-3 rounded-lg border border-dashed border-[#12A89D]/60 bg-[#12A89D]/5 space-y-2.5 text-center">
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  {ocrRunning
                    ? `Scanning card... ${ocrProgress}%`
                    : 'Drop or select visiting card JPG/PNG for offline OCR extraction.'}
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#12A89D] hover:bg-[#0E8F85] text-white font-medium cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{ocrRunning ? `Scanning ${ocrProgress}%` : 'Upload Card Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleCardImageUpload}
                    disabled={ocrRunning}
                    className="hidden"
                  />
                </label>
              </div>

              {cardPreviewUrl && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-[#0F1929] p-2">
                  <img
                    src={cardPreviewUrl}
                    alt="Visiting Card Preview"
                    className="max-h-36 w-full object-contain mx-auto"
                  />
                </div>
              )}

              <div>
                <FieldLabel>
                  Paste Card / WhatsApp Text (Auto-Fill) {ocrConfidence !== undefined ? `· ${ocrConfidence}% conf.` : ''}
                </FieldLabel>
                <div className="flex gap-1.5">
                  <Textarea
                    rows={3}
                    value={ocrRawText}
                    onChange={(e) => setOcrRawText(e.target.value)}
                    placeholder="Paste raw card text or contact message..."
                    className="text-[11px] font-mono-num flex-1"
                  />
                </div>
                {ocrRawText.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = parseVisitingCardText(ocrRawText);
                      applyParsedFields(parsed, captureSource === 'Visiting Card OCR' ? 'Visiting Card OCR' : 'Manual', ocrRawText);
                      toast.success('Extracted contact fields from pasted text.');
                    }}
                    className="mt-1.5 text-[11px] font-semibold text-[#12A89D] hover:underline cursor-pointer"
                  >
                    Re-extract fields from text →
                  </button>
                )}
              </div>
            </div>

            {/* Right column: Contact fields & What Client Needs */}
            <div className="lg:col-span-8 space-y-3">
              {duplicateMatch && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 space-y-1.5">
                  <div className="flex items-start gap-2 text-amber-900 dark:text-amber-300 font-medium">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>
                      Matches {duplicateMatch.kind}: <strong>{duplicateMatch.name}</strong> ({duplicateMatch.id}).
                    </span>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-amber-800 dark:text-amber-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowDuplicateOverride}
                      onChange={(e) => setAllowDuplicateOverride(e.target.checked)}
                      className="accent-[#12A89D]"
                    />
                    <span>Save anyway as separate Smart Contact</span>
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <FieldLabel required>Full Name</FieldLabel>
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Vikramaditya Kulkarni" className="h-8 text-xs" />
                </div>
                <div>
                  <FieldLabel required>Mobile Number</FieldLabel>
                  <Input value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="+91 98201 11223" className="h-8 text-xs" />
                </div>
                <div>
                  <FieldLabel>Email</FieldLabel>
                  <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.in" className="h-8 text-xs" />
                </div>
                <div>
                  <FieldLabel>Company / Firm</FieldLabel>
                  <Input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Apex Precision Pvt Ltd" className="h-8 text-xs" />
                </div>
                <div>
                  <FieldLabel>Designation</FieldLabel>
                  <Input value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="Managing Director" className="h-8 text-xs" />
                </div>
                <div>
                  <FieldLabel>City</FieldLabel>
                  <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Mumbai / Pune" className="h-8 text-xs" />
                </div>
                <div>
                  <FieldLabel>Preferred Product</FieldLabel>
                  <NativeSelect
                    value={preferredProduct}
                    onChange={(e) => setPreferredProduct(e.target.value as ProductCategory)}
                    className="h-8 text-xs"
                  >
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel>What Client Needs</FieldLabel>
                  <Input
                    value={clientNeed}
                    onChange={(e) => setClientNeed(e.target.value)}
                    placeholder="e.g. Wants ₹50k monthly SIP + ₹1 Cr family health cover"
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1">
                  {availableTags.slice(0, 5).map((tag) => {
                    const selected = tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          setTags((prev) =>
                            selected ? prev.filter((x) => x !== tag) : [...prev, tag]
                          )
                        }
                        className={cn(
                          'px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer',
                          selected
                            ? 'bg-[#12A89D] text-white border-[#12A89D]'
                            : 'bg-white dark:bg-[#0F1929] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        )}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setScannerOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="accent"
                    size="sm"
                    disabled={saving || isReviewer || (Boolean(duplicateMatch) && !allowDuplicateOverride)}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save Contact'}
                  </Button>
                </div>
              </div>
            </div>
          </form>
        </Card>
      )}

      {/* Compact Filters */}
      <Card className="p-3.5 space-y-2.5">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, firm, client need, mobile, city..."
              className="pl-9 h-9 text-xs"
            />
          </div>
          <NativeSelect
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as typeof sourceFilter)}
            className="h-9 text-xs"
          >
            <option value="All">All Capture Sources</option>
            <option value="Visiting Card OCR">Visiting Card OCR</option>
            <option value="QR / vCard">QR / vCard</option>
            <option value="Digital Card">Digital Card</option>
            <option value="Manual">Manual</option>
            <option value="Excel Import">Excel Import</option>
          </NativeSelect>
          <NativeSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="h-9 text-xs"
          >
            <option value="All">All Statuses</option>
            <option value="Contact Only">Ready to Contact</option>
            <option value="Converted to Lead">Moved to Lead Master</option>
            <option value="Duplicate">Duplicate Flagged</option>
          </NativeSelect>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500 mr-1">Tags:</span>
          <button
            type="button"
            onClick={() => setSelectedTag('All')}
            className={cn(
              'px-2 py-0.5 rounded border cursor-pointer',
              selectedTag === 'All'
                ? 'bg-[#14243A] text-white border-[#14243A]'
                : 'bg-white dark:bg-[#0F1929] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
            )}
          >
            All ({contacts.length})
          </button>
          {availableTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(tag)}
              className={cn(
                'px-2 py-0.5 rounded border cursor-pointer',
                selectedTag === tag
                  ? 'bg-[#12A89D] text-white border-[#12A89D]'
                  : 'bg-white dark:bg-[#0F1929] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              )}
            >
              {tag}
            </button>
          ))}
        </div>
      </Card>

      {/* Clean 5-Column Zero-Scroll Contact Table */}
      <Card className="overflow-hidden">
        {filteredContacts.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <BookUser className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="text-sm font-semibold text-[#14243A] dark:text-white">
              No matching Smart Contacts
            </div>
            <p className="text-xs text-slate-500">
              Scan a visiting card, paste QR/vCard text, or import an Excel sheet to capture networking contacts.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0F1929] text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 whitespace-nowrap">Contact &amp; Firm</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Reach Out</th>
                  <th className="py-2.5 px-3">What Client Needs</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Source &amp; Owner</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredContacts.map((contact) => {
                  const cleanDigits = cleanIndianMobileDigits(contact.mobile);
                  const waHref =
                    cleanDigits.length === 10
                      ? `https://wa.me/91${cleanDigits}?text=${encodeURIComponent(
                          `Namaste ${contact.fullName}, connecting from iYojana Wealth Advisory.`
                        )}`
                      : `https://wa.me/`;
                  const telHref = cleanDigits.length === 10 ? `tel:+91${cleanDigits}` : `tel:${contact.mobile}`;

                  return (
                    <tr key={contact.id} className="hover:bg-slate-50/90 dark:hover:bg-[#1A2B44]/60 transition-colors">
                      <td className="py-2.5 px-3 align-top">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-[#14243A] dark:text-white">
                            {contact.fullName}
                          </span>
                          <span className="text-[11px] font-mono-num text-slate-400">{contact.id}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[230px]">
                          {[contact.designation, contact.company, contact.city].filter(Boolean).join(' · ') || 'Individual Contact'}
                        </div>
                        <div className="mt-1">
                          <SemanticStatus
                            label={contact.conversionStatus}
                            tone={
                              contact.conversionStatus === 'Converted to Lead'
                                ? 'green'
                                : contact.conversionStatus === 'Duplicate'
                                ? 'amber'
                                : 'blue'
                            }
                          />
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <div className="font-mono-num text-[#14243A] dark:text-slate-100">
                          {contact.mobile}
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[11px]">
                          <a
                            href={telHref}
                            className="inline-flex items-center gap-1 text-[#12A89D] hover:underline font-medium"
                          >
                            <Phone className="w-3 h-3" />
                            Call
                          </a>
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-600 hover:underline font-medium"
                          >
                            <MessageCircle className="w-3 h-3" />
                            WhatsApp
                          </a>
                          {contact.email && (
                            <a
                              href={`mailto:${contact.email}`}
                              className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:underline"
                            >
                              <Mail className="w-3 h-3" />
                              Email
                            </a>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top max-w-[280px]">
                        <div className="text-[#14243A] dark:text-slate-100 font-medium">
                          {contact.preferredProduct ? `${contact.preferredProduct}: ` : ''}
                          <span className="font-normal text-slate-600 dark:text-slate-300">
                            {contact.clientNeed || contact.notes || 'Not captured yet'}
                          </span>
                        </div>
                        {contact.interactionHistory && contact.interactionHistory.length > 0 && (
                          <div className="text-[11px] text-slate-400 truncate mt-0.5">
                            {contact.interactionHistory[contact.interactionHistory.length - 1]}
                          </div>
                        )}
                        {noteTargetId === contact.id ? (
                          <div className="flex items-center gap-1.5 mt-1.5">
                            <Input
                              value={noteDraft}
                              onChange={(e) => setNoteDraft(e.target.value)}
                              placeholder="Log need or call note..."
                              className="h-7 text-[11px] flex-1"
                            />
                            <Button variant="accent" size="sm" className="h-7 px-2 text-[11px]" onClick={() => void handleAddInteractionNote(contact)}>
                              Save
                            </Button>
                            <Button variant="ghost" size="sm" className="h-7 px-1.5 text-[11px]" onClick={() => setNoteTargetId(null)}>
                              ×
                            </Button>
                          </div>
                        ) : (
                          !isReviewer && (
                            <button
                              type="button"
                              onClick={() => {
                                setNoteTargetId(contact.id);
                                setNoteDraft('');
                              }}
                              className="inline-flex items-center gap-1 text-[11px] text-[#12A89D] hover:underline mt-1 cursor-pointer"
                            >
                              <MessageSquarePlus className="w-3 h-3" />
                              Update Need / Note
                            </button>
                          )
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top whitespace-nowrap text-[11px] text-slate-500">
                        <div className="font-medium text-slate-700 dark:text-slate-200">
                          {contact.captureSource}
                          {contact.ocrConfidence ? ` (${contact.ocrConfidence}%)` : ''}
                        </div>
                        <div className="font-mono-num mt-0.5">
                          {getEmployeeName(contact.ownerId).split(' ')[0]} · {formatDateIN(contact.createdAt)}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {contact.conversionStatus === 'Converted to Lead' && contact.convertedLeadId ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-[11px]"
                              onClick={() => navigate(`/leads?lead=${contact.convertedLeadId}`)}
                            >
                              <CheckCircle2 className="w-3 h-3 text-[#16A34A]" />
                              {contact.convertedLeadId}
                            </Button>
                          ) : (
                            <Button
                              variant="accent"
                              size="sm"
                              className="h-7 px-2.5 text-[11px]"
                              disabled={isReviewer}
                              onClick={() => {
                                setConvertTarget(contact);
                                setConvProduct(contact.preferredProduct || 'Mutual Funds');
                                setConvNeed(contact.clientNeed || '');
                                setConvOwnerId(contact.ownerId || activeActor.employeeId || 'EMP-03');
                              }}
                            >
                              <ArrowRightCircle className="w-3 h-3" />
                              To Lead
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Download vCard (.vcf)"
                            onClick={() => handleDownloadVcf(contact)}
                            className="h-7 px-1.5"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </Button>
                          {!isReviewer && (
                            confirmDeleteId === contact.id ? (
                              <Button
                                variant="danger"
                                size="sm"
                                onClick={async () => {
                                  await deleteContact(contact.id);
                                  setConfirmDeleteId(null);
                                  toast.success('Contact deleted.');
                                }}
                                className="h-7 px-2 text-[11px]"
                              >
                                Delete
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Delete contact"
                                onClick={() => setConfirmDeleteId(contact.id)}
                                className="h-7 px-1.5 text-slate-400 hover:text-[#DC2626]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* QR / vCard Modal */}
      <ModalDialog
        open={qrModalOpen}
        onOpenChange={setQrModalOpen}
        title="Import QR / vCard (.vcf)"
        description="Upload a .vcf contact file or paste decoded QR (VCARD / MECARD) text."
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setQrModalOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleParseQrOrVCard}>Parse into Capture Desk</Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F1929] cursor-pointer">
            <span>Upload .vcf vCard file</span>
            <span className="text-[#12A89D] font-medium">Choose .vcf</span>
            <input type="file" accept=".vcf,text/vcard" onChange={handleVcfFileUpload} className="hidden" />
          </label>
          <div>
            <FieldLabel>Or Paste QR / vCard / MECARD Text</FieldLabel>
            <Textarea
              rows={6}
              value={qrRawInput}
              onChange={(e) => setQrRawInput(e.target.value)}
              placeholder={'BEGIN:VCARD\nFN:Rohan Deshmukh\nORG:Deshmukh Infra\nTEL:+91 98201 55443\nEMAIL:rohan@deshmukh.in\nEND:VCARD'}
              className="font-mono-num text-[11px]"
            />
          </div>
        </div>
      </ModalDialog>

      {/* Explicit Convert to Lead Modal */}
      <ModalDialog
        open={Boolean(convertTarget)}
        onOpenChange={(o) => !o && setConvertTarget(null)}
        title={`Convert Contact to Lead · ${convertTarget?.fullName || ''}`}
        description="Carries the client's need and preferred product directly into Lead Master."
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setConvertTarget(null)}>Cancel</Button>
            <Button variant="accent" size="sm" disabled={converting} onClick={handleConvertToLead}>
              {converting ? 'Converting...' : 'Create Lead in Lead Master'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleConvertToLead} className="space-y-3 text-xs">
          <div>
            <FieldLabel>Primary Product Interest</FieldLabel>
            <NativeSelect
              value={convProduct}
              onChange={(e) => setConvProduct(e.target.value as ProductCategory)}
            >
              {PRODUCT_CATEGORIES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>What Client Needs / Requirement</FieldLabel>
            <Input
              value={convNeed}
              onChange={(e) => setConvNeed(e.target.value)}
              placeholder="e.g. Monthly SIP + Term insurance review"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Segment</FieldLabel>
              <NativeSelect value={convSegment} onChange={(e) => setConvSegment(e.target.value as Segment)}>
                <option value="Retail">Retail</option>
                <option value="HNI">HNI</option>
                <option value="Ultra HNI">Ultra HNI</option>
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Priority</FieldLabel>
              <NativeSelect value={convPriority} onChange={(e) => setConvPriority(e.target.value as Lead['priority'])}>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </NativeSelect>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Assigned Lead Owner</FieldLabel>
              <NativeSelect value={convOwnerId} onChange={(e) => setConvOwnerId(e.target.value)}>
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>{emp.name}</option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Next Follow-up Date</FieldLabel>
              <Input type="date" value={convFollowUpDate} onChange={(e) => setConvFollowUpDate(e.target.value)} />
            </div>
          </div>
        </form>
      </ModalDialog>

      <ExcelImportModal
        open={importOpen}
        onOpenChange={setImportOpen}
        defaultModule="Contacts"
      />
    </div>
  );
}
