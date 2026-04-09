import React, { useState } from 'react';
import { api } from '../api';
import { UserProfile } from '../types';
import { FileUp, CheckCircle2, Loader2, AlertCircle, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../lib/utils';

interface CertificateManagerProps {
  user: UserProfile;
  onUpdate: (updatedUser: UserProfile) => void;
}

export const CertificateManager: React.FC<CertificateManagerProps> = ({ user, onUpdate }) => {
  const [uploading, setUploading] = useState<'degree' | 'experience' | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'degree' | 'experience') => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Basic validation
    if (file.size > 5 * 1024 * 1024) {
      toast.error('File size must be less than 5MB');
      return;
    }

    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowedTypes.includes(file.type)) {
      toast.error('Only PDF, JPG, and PNG files are allowed');
      return;
    }

    setUploading(type);
    try {
      // 1. Upload to Storage
      const path = `certificates/${user.uid}/${type}_${Date.now()}_${file.name}`;
      const url = await api.storage.uploadFile(file, path);
      
      // 2. AI Verification
      toast.info(`Analyzing ${type} certificate with AI...`, { duration: 5000 });
      
      // Convert file to base64 for Gemini
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve) => {
        reader.onload = () => {
          const base64 = (reader.result as string).split(',')[1];
          resolve(base64);
        };
        reader.readAsDataURL(file);
      });
      
      const base64Data = await base64Promise;
      const verification = await api.ai.verifyCertificate(base64Data, file.type, type);
      
      const updateData: Partial<UserProfile> = type === 'degree' 
        ? { degreeCertificateUrl: url } 
        : { experienceCertificateUrl: url };
      
      // Update verification status based on AI result
      // If both are uploaded, we check overall status
      const isOtherUploaded = type === 'degree' ? !!user.experienceCertificateUrl : !!user.degreeCertificateUrl;
      
      if (verification.isValid) {
        toast.success(`AI verified your ${type} certificate!`);
        if (isOtherUploaded) {
          updateData.verificationStatus = 'verified';
          updateData.verificationNotes = 'All documents verified by AI.';
        } else {
          updateData.verificationStatus = 'pending';
          updateData.verificationNotes = `Waiting for ${type === 'degree' ? 'experience' : 'degree'} certificate.`;
        }
      } else {
        updateData.verificationStatus = 'rejected';
        updateData.verificationNotes = `AI flagged ${type} certificate: ${verification.reason}`;
        toast.error(`AI flagged your ${type} certificate: ${verification.reason}`, { duration: 10000 });
      }
      
      await api.auth.updateProfile(user.uid, updateData);
      onUpdate({ ...user, ...updateData });
    } catch (error: any) {
      toast.error(error.message || 'Failed to process certificate');
    } finally {
      setUploading(null);
    }
  };

  return (
    <div className="bg-white border border-zinc-200 rounded-[32px] p-8 shadow-sm space-y-6">
      <div className="space-y-1">
        <h3 className="text-xl font-black text-zinc-900">Professional Credentials</h3>
        <p className="text-zinc-500 text-sm">Please upload your certificates to verify your expertise.</p>
      </div>

      <div className="grid sm:grid-cols-2 gap-6">
        {/* Degree Certificate */}
        <div className="space-y-3">
          <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Degree Certificate</label>
          <div className={cn(
            "relative group border-2 border-dashed rounded-2xl p-6 transition-all flex flex-col items-center justify-center text-center gap-3",
            user.degreeCertificateUrl 
              ? "border-emerald-100 bg-emerald-50/30" 
              : "border-zinc-100 bg-zinc-50/50 hover:border-zinc-300 hover:bg-zinc-50"
          )}>
            {user.degreeCertificateUrl ? (
              <>
                <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-zinc-900">Certificate Uploaded</p>
                  <a 
                    href={user.degreeCertificateUrl} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="text-xs text-emerald-600 font-bold hover:underline flex items-center justify-center gap-1"
                  >
                    <FileText className="w-3 h-3" /> View Document
                  </a>
                </div>
              </>
            ) : (
              <>
                <div className="w-12 h-12 bg-zinc-100 text-zinc-400 rounded-full flex items-center justify-center group-hover:scale-110 transition-transform">
                  {uploading === 'degree' ? <Loader2 className="w-6 h-6 animate-spin" /> : <FileUp className="w-6 h-6" />}
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-zinc-900">Upload Degree</p>
                  <p className="text-[10px] text-zinc-400">PDF, JPG or PNG (max 5MB)</p>
                </div>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => handleFileUpload(e, 'degree')}
                  disabled={!!uploading}
                  className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                />
              </>
            )}
          </div>
        </div>

        {/* Experience Certificate */}
        <div className="space-y-3">
          <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Experience Certificate</label>
          <div className={cn(
            "relative group border-2 border-dashed rounded-2xl p-6 transition-all flex flex-col items-center justify-center text-center gap-3",
            user.experienceCertificateUrl 
              ? "border-emerald-100 bg-emerald-50/30" 
              : "border-zinc-100 bg-zinc-50/50 hover:border-zinc-300 hover:bg-zinc-50"
          )}>
            {user.experienceCertificateUrl ? (
              <>
                <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-zinc-900">Certificate Uploaded</p>
                  <a 
                    href={user.experienceCertificateUrl} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="text-xs text-emerald-600 font-bold hover:underline flex items-center justify-center gap-1"
                  >
                    <FileText className="w-3 h-3" /> View Document
                  </a>
                </div>
              </>
            ) : (
              <>
                <div className="w-12 h-12 bg-zinc-100 text-zinc-400 rounded-full flex items-center justify-center group-hover:scale-110 transition-transform">
                  {uploading === 'experience' ? <Loader2 className="w-6 h-6 animate-spin" /> : <FileUp className="w-6 h-6" />}
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-zinc-900">Upload Experience</p>
                  <p className="text-[10px] text-zinc-400">PDF, JPG or PNG (max 5MB)</p>
                </div>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => handleFileUpload(e, 'experience')}
                  disabled={!!uploading}
                  className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                />
              </>
            )}
          </div>
        </div>
      </div>

      {user.verificationStatus === 'rejected' && (
        <div className="flex items-start gap-3 p-4 bg-red-50 rounded-2xl border border-red-100">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-xs font-bold text-red-700">Verification Rejected</p>
            <p className="text-xs text-red-600 leading-relaxed">{user.verificationNotes}</p>
            <p className="text-[10px] text-red-500 font-medium">Please re-upload a clear, authentic document.</p>
          </div>
        </div>
      )}

      {user.verificationStatus === 'verified' && (
        <div className="flex items-start gap-3 p-4 bg-emerald-50 rounded-2xl border border-emerald-100">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-xs font-bold text-emerald-700">Profile Verified</p>
            <p className="text-xs text-emerald-600 leading-relaxed">Your professional credentials have been verified by our AI system. You now have full access to the platform.</p>
          </div>
        </div>
      )}

      {(!user.degreeCertificateUrl || !user.experienceCertificateUrl) && (
        <div className="flex items-start gap-3 p-4 bg-amber-50 rounded-2xl border border-amber-100">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-700 leading-relaxed">
            <span className="font-bold">Verification Mandatory:</span> Both certificates are required. Our AI will analyze them for authenticity before you can access tasks.
          </p>
        </div>
      )}
    </div>
  );
};
