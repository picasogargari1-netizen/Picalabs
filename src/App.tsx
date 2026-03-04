import React, { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Upload, 
  Image as ImageIcon, 
  Sparkles, 
  Download, 
  RefreshCw, 
  CheckCircle2, 
  ArrowRight,
  Info,
  Camera,
  ChevronDown,
  LayoutGrid,
  User,
  Palette,
  Box,
  Video,
  Settings,
  Key,
  Play,
  Loader2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { enhanceProductImage, constructPrompt, GenerationOptions, GenerationResult } from './services/geminiService';

export default function App() {
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [generatedImages, setGeneratedImages] = useState<GenerationResult[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatingVideoId, setGeneratingVideoId] = useState<number | null>(null);
  const [videoUrls, setVideoUrls] = useState<Record<number, string>>({});
  const [activeTab, setActiveTab] = useState<'photo' | 'video'>('photo');
  const [replicateToken, setReplicateToken] = useState<string>(localStorage.getItem('replicate_token') || '');
  const [showTokenModal, setShowTokenModal] = useState(false);

  const [options, setOptions] = useState<GenerationOptions>({
    category: 'clothing',
    targetAudience: 'luxury',
    useCase: 'premium gifting',
    fitType: 'slim fit',
    season: 'summer',
    genderAge: 'adult men',
    background: 'studio backdrop',
    customBackground: '',
    lighting: 'studio lighting',
    mood: 'luxury',
    modelPreference: 'no-model',
    ethnicity: 'Any',
    skinTone: 'Natural',
    ageRange: '20-30',
    poseType: 'standing',
    expression: 'neutral',
    composition: '45-degree angle'
  });

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        setOriginalImage(reader.result as string);
        setGeneratedImages([]);
        setError(null);
      };
      reader.readAsDataURL(file);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/*': [] },
    multiple: false
  } as any);

  const handleGenerate = async () => {
    if (!originalImage) return;

    setIsGenerating(true);
    setError(null);
    
    if (activeTab === 'photo') {
      setGeneratedImages([]);
    } else {
      setVideoUrls({});
    }

    try {
      if (activeTab === 'photo') {
        const results = await enhanceProductImage(originalImage, options);
        setGeneratedImages(results);
        
        if (results.length > 0) {
          confetti({
            particleCount: 150,
            spread: 80,
            origin: { y: 0.6 },
            colors: ['#4f46e5', '#10b981', '#f59e0b']
          });
        }
      } else {
        // Video Generation with Replicate (Polling)
        const videoPrompt = constructPrompt(options, "Cinematic Motion Showcase");
        const response = await fetch('/api/generate-video', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageUrl: originalImage,
            prompt: videoPrompt + "\n\n**Video Specific Instructions:**\n- Create a smooth 5-second cinematic slow-motion video.\n- The camera should slowly pan or zoom to showcase the product details.\n- Maintain high-end commercial aesthetic.",
            replicateToken: replicateToken || undefined
          })
        });

        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || 'Failed to start video generation');
        }

        const { id } = await response.json();
        const url = await pollForVideo(id);
        setVideoUrls({ 0: url });
        
        confetti({
          particleCount: 150,
          spread: 80,
          origin: { y: 0.6 },
          colors: ['#f43f5e', '#8b5cf6', '#3b82f6']
        });
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Generation failed. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const downloadImage = (url: string, angle: string) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = `proshot-${angle.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const reset = () => {
    setOriginalImage(null);
    setGeneratedImages([]);
    setError(null);
  };

  const updateOption = (key: keyof GenerationOptions, value: string) => {
    setOptions(prev => ({ ...prev, [key]: value }));
  };

  const pollForVideo = async (predictionId: string): Promise<string> => {
    const maxAttempts = 60; // 5 minutes with 5s delay
    const delay = 5000;

    for (let i = 0; i < maxAttempts; i++) {
      const response = await fetch(`/api/check-video/${predictionId}`, {
        headers: {
          'x-replicate-token': replicateToken || ''
        }
      });
      
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to check video status');
      }

      const data = await response.json();

      if (data.status === 'succeeded') {
        // Proxy the download to avoid CORS
        const proxyResponse = await fetch(`/api/proxy-video?url=${encodeURIComponent(data.videoUrl)}`);
        if (!proxyResponse.ok) throw new Error('Failed to download video from proxy');
        const blob = await proxyResponse.blob();
        return URL.createObjectURL(blob);
      }

      if (data.status === 'failed') {
        throw new Error(data.error || 'Video generation failed');
      }

      // Wait before next poll
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    throw new Error('Video generation timed out');
  };

  const handleCreateVideo = async (index: number, imageUrl: string, angle: string) => {
    setGeneratingVideoId(index);
    setError(null);

    try {
      const response = await fetch('/api/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageUrl,
          prompt: `Cinematic product showcase of a ${options.category}, ${angle}, ${options.lighting}, ${options.mood} mood, slow camera movement, professional commercial quality`,
          replicateToken: replicateToken || undefined
        })
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to start video generation');
      }

      const { id } = await response.json();
      const url = await pollForVideo(id);
      setVideoUrls(prev => ({ ...prev, [index]: url }));
      
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.8 },
        colors: ['#f43f5e', '#8b5cf6', '#3b82f6']
      });
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Video generation failed. Please check your Replicate token.');
    } finally {
      setGeneratingVideoId(null);
    }
  };

  const saveTokens = () => {
    localStorage.setItem('replicate_token', replicateToken);
    setShowTokenModal(false);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 font-sans pb-24 lg:pb-0">
      {/* Token Modal */}
      {showTokenModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl overflow-y-auto max-h-[90vh]"
          >
            <div className="flex items-center gap-3 mb-6">
              <div className="bg-indigo-100 p-3 rounded-2xl">
                <Key className="w-6 h-6 text-indigo-600" />
              </div>
              <h3 className="text-xl font-black">API Settings</h3>
            </div>
            
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-black text-slate-700 mb-2 uppercase tracking-wider">Replicate Token (Primary)</label>
                <p className="text-slate-500 text-xs mb-3 leading-relaxed">
                  Required for high-quality video. Get your token at <a href="https://replicate.com/account/api-tokens" target="_blank" rel="noopener noreferrer" className="text-indigo-600 font-bold underline">replicate.com</a>.
                </p>
                <input 
                  type="password"
                  placeholder="r8_..."
                  value={replicateToken}
                  onChange={(e) => setReplicateToken(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>

            <div className="flex gap-3 mt-8">
              <button 
                onClick={() => setShowTokenModal(false)}
                className="flex-1 px-6 py-3 rounded-xl font-bold text-slate-500 hover:bg-slate-100 transition-all"
              >
                Cancel
              </button>
              <button 
                onClick={saveTokens}
                className="flex-1 bg-indigo-600 text-white px-6 py-3 rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200"
              >
                Save Settings
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-3 group cursor-pointer" onClick={() => setActiveTab('photo')}>
            <div className="bg-indigo-600 p-1.5 sm:p-2 rounded-xl sm:rounded-2xl rotate-3 group-hover:rotate-0 transition-all shadow-lg shadow-indigo-200">
              <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tighter text-slate-900">
              PicaLabs<span className="text-indigo-600">.ai</span>
            </h1>
          </div>
          
          <div className="flex items-center gap-2 sm:gap-4">
            <button 
              onClick={() => setShowTokenModal(true)}
              className="p-2 sm:p-2.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all flex items-center gap-2"
              title="API Settings"
            >
              <Settings className="w-5 h-5 sm:w-6 sm:h-6" />
              <span className="hidden sm:inline text-xs font-bold uppercase tracking-widest">Settings</span>
            </button>
            
            <button 
              onClick={reset}
              className="text-xs sm:text-sm font-bold text-slate-500 hover:text-indigo-600 flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl hover:bg-slate-50 transition-all border border-transparent hover:border-slate-200"
            >
              <RefreshCw className="w-4 h-4" />
              <span className="hidden xs:inline">Reset</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        {error && (
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 p-4 bg-rose-50 border border-rose-100 rounded-xl text-rose-600 text-sm font-medium flex items-center gap-3"
          >
            <Info className="w-5 h-5 flex-shrink-0" />
            <div className="flex-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p>{error}</p>
              {(error.toLowerCase().includes('token') || error.toLowerCase().includes('unauthorized')) && (
                <button 
                  onClick={() => setShowTokenModal(true)}
                  className="bg-rose-600 text-white px-4 py-1.5 rounded-lg text-xs font-bold hover:bg-rose-700 transition-all w-fit"
                >
                  Set Token
                </button>
              )}
            </div>
            <button onClick={() => setError(null)} className="text-rose-400 hover:text-rose-600">
              <RefreshCw className="w-4 h-4" />
            </button>
          </motion.div>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
          
          {/* Left Column: Editor & Results */}
          <div className="lg:col-span-7 space-y-6 sm:space-y-8 order-1">
            {!originalImage ? (
              <div className="space-y-8">
                {/* Mode Switcher */}
                <div className="flex p-1 bg-slate-100 rounded-2xl w-fit mx-auto">
                  <button 
                    onClick={() => setActiveTab('photo')}
                    className={`px-6 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${activeTab === 'photo' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    <Camera className="w-4 h-4" />
                    Photo Studio
                  </button>
                  <button 
                    onClick={() => setActiveTab('video')}
                    className={`px-6 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${activeTab === 'video' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    <Video className="w-4 h-4" />
                    Video Studio
                  </button>
                </div>

                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  {...getRootProps()}
                  className={`
                    relative border-2 border-dashed rounded-2xl sm:rounded-[2rem] p-8 sm:p-16 text-center cursor-pointer
                    transition-all duration-300 ease-in-out min-h-[350px] sm:min-h-[500px] flex flex-col items-center justify-center
                    ${isDragActive ? 'border-indigo-500 bg-indigo-50/50 scale-[0.99]' : 'border-slate-200 bg-white hover:border-indigo-400 hover:shadow-xl hover:shadow-indigo-500/5'}
                  `}
                >
                  <input {...getInputProps()} />
                  <div className="bg-indigo-600/10 p-4 sm:p-6 rounded-2xl sm:rounded-3xl mb-6 sm:mb-8 relative">
                    {activeTab === 'photo' ? (
                      <Camera className="w-8 h-8 sm:w-12 h-12 text-indigo-600" />
                    ) : (
                      <Video className="w-8 h-8 sm:w-12 h-12 text-indigo-600" />
                    )}
                    <div className="absolute -top-2 -right-2 bg-indigo-600 text-white text-[8px] font-black px-2 py-1 rounded-full flex items-center gap-1 shadow-lg">
                      {activeTab === 'photo' ? 'PHOTO MODE' : 'REPLICATE'}
                    </div>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold mb-2 sm:mb-3">
                    {activeTab === 'photo' ? 'Create Professional Photos' : 'Create Cinematic Videos with Replicate'}
                  </h3>
                  <p className="text-slate-500 mb-6 sm:mb-8 text-sm sm:text-base max-w-sm mx-auto leading-relaxed">
                    {activeTab === 'photo' 
                      ? "Upload your product image to generate 4 professional studio angles with perfect lighting."
                      : "Upload your product image to transform it into a cinematic 5-second commercial video using Replicate."}
                  </p>
                  <button className="bg-indigo-600 text-white px-8 sm:px-10 py-3 sm:py-4 rounded-xl sm:rounded-2xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200 active:scale-95 text-sm sm:text-base">
                    {activeTab === 'photo' ? 'Start Photo Studio' : 'Start Video Studio'}
                  </button>
                </motion.div>

                {/* Features Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-6 bg-white rounded-[2rem] border border-slate-200 shadow-sm">
                    <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center mb-4">
                      <Camera className="w-5 h-5 text-indigo-600" />
                    </div>
                    <h4 className="font-bold mb-2">Photo Studio</h4>
                    <ul className="text-xs text-slate-500 space-y-2">
                      <li className="flex items-center gap-2"><CheckCircle2 className="w-3 h-3 text-emerald-500" /> 4 Professional Angles</li>
                      <li className="flex items-center gap-2"><CheckCircle2 className="w-3 h-3 text-emerald-500" /> Studio Lighting</li>
                      <li className="flex items-center gap-2"><CheckCircle2 className="w-3 h-3 text-emerald-500" /> Custom Backgrounds</li>
                    </ul>
                  </div>
                  <div className="p-6 bg-white rounded-[2rem] border border-slate-200 shadow-sm">
                    <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center mb-4">
                      <Video className="w-5 h-5 text-indigo-600" />
                    </div>
                    <h4 className="font-bold mb-2">Video Studio</h4>
                    <ul className="text-xs text-slate-500 space-y-2">
                      <li className="flex items-center gap-2"><CheckCircle2 className="w-3 h-3 text-emerald-500" /> Cinematic Motion</li>
                      <li className="flex items-center gap-2"><CheckCircle2 className="w-3 h-3 text-emerald-500" /> Replicate Engine</li>
                      <li className="flex items-center gap-2"><CheckCircle2 className="w-3 h-3 text-emerald-500" /> 720p/1080p Commercials</li>
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-6 sm:space-y-8">
                {/* Original Preview */}
                <div className="bg-white rounded-2xl sm:rounded-[2rem] border border-slate-200 p-4 sm:p-6 shadow-sm">
                  <div className="flex items-center justify-between mb-3 sm:mb-4">
                    <h3 className="text-[10px] sm:text-sm font-bold text-slate-400 uppercase tracking-[0.2em]">Source Image</h3>
                    <button onClick={reset} className="text-[10px] sm:text-xs font-bold text-indigo-600 hover:bg-indigo-50 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg transition-all">Change Photo</button>
                  </div>
                  <div className="aspect-[16/9] bg-slate-50 rounded-xl sm:rounded-2xl overflow-hidden border border-slate-100">
                    <img 
                      src={originalImage} 
                      alt="Original" 
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                </div>

                {/* Results Grid */}
                <div className="space-y-4 sm:space-y-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg sm:text-xl font-bold flex items-center gap-2">
                      {activeTab === 'photo' ? (
                        <>
                          <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-600" />
                          Generated Variations
                        </>
                      ) : (
                        <>
                          <Video className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-600" />
                          Generated Video
                        </>
                      )}
                    </h3>
                    {generatedImages.length > 0 && activeTab === 'photo' && (
                      <span className="text-[10px] sm:text-xs font-bold bg-indigo-100 text-indigo-700 px-2 sm:px-3 py-1 rounded-full">4 Angles Created</span>
                    )}
                    {videoUrls[0] && activeTab === 'video' && (
                      <span className="text-[10px] sm:text-xs font-bold bg-emerald-100 text-emerald-700 px-2 sm:px-3 py-1 rounded-full">Video Rendered</span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                    {isGenerating ? (
                      Array.from({ length: activeTab === 'photo' ? 4 : 1 }).map((_, i) => (
                        <div key={i} className={`bg-white rounded-2xl sm:rounded-[2rem] border border-slate-100 shadow-sm flex flex-col items-center justify-center p-6 sm:p-8 relative overflow-hidden ${activeTab === 'video' ? 'col-span-full aspect-video' : 'aspect-square'}`}>
                          <div className="w-10 h-10 sm:w-12 h-12 border-4 border-indigo-50 border-t-indigo-600 rounded-full animate-spin mb-4"></div>
                          <p className="text-xs sm:text-sm font-bold text-slate-400 animate-pulse text-center">
                            {activeTab === 'photo' ? `Generating Angle ${i + 1}...` : 'Rendering Cinematic Video...'}
                          </p>
                          <div className="absolute bottom-0 left-0 w-full h-1 bg-slate-100">
                            <motion.div 
                              initial={{ width: 0 }}
                              animate={{ width: '100%' }}
                              transition={{ duration: activeTab === 'photo' ? 15 : 60, ease: "linear" }}
                              className="h-full bg-indigo-600"
                            />
                          </div>
                        </div>
                      ))
                    ) : activeTab === 'video' && videoUrls[0] ? (
                      <motion.div 
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="col-span-full aspect-video bg-slate-900 rounded-2xl sm:rounded-[2rem] overflow-hidden shadow-2xl relative group border border-slate-800"
                      >
                        <video 
                          key={videoUrls[0]}
                          src={videoUrls[0]} 
                          className="w-full h-full object-contain"
                          controls
                          autoPlay
                          loop
                          playsInline
                        />
                        <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity flex gap-2">
                          <a 
                            href={videoUrls[0]}
                            download={`picalabs-video-${Date.now()}.mp4`}
                            className="bg-white/20 hover:bg-white/40 backdrop-blur-md p-3 rounded-full text-white transition-all"
                            title="Download Video"
                          >
                            <Download className="w-5 h-5" />
                          </a>
                          <button 
                            onClick={() => setVideoUrls({})}
                            className="bg-white/20 hover:bg-white/40 backdrop-blur-md p-3 rounded-full text-white transition-all"
                            title="Clear Video"
                          >
                            <RefreshCw className="w-5 h-5" />
                          </button>
                        </div>
                      </motion.div>
                    ) : generatedImages.length > 0 ? (
                      generatedImages.map((img, i) => (
                        <motion.div 
                          key={i}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: i * 0.1 }}
                          className="group relative aspect-square bg-white rounded-2xl sm:rounded-[2rem] border border-slate-200 shadow-sm overflow-hidden hover:shadow-xl transition-all"
                        >
                          <img 
                            src={img.imageUrl} 
                            alt={img.angle} 
                            className="w-full h-full object-contain p-4"
                            referrerPolicy="no-referrer"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-3 backdrop-blur-[2px]">
                            <span className="text-white font-bold text-base sm:text-lg">{img.angle}</span>
                            <div className="flex flex-col gap-2 w-full px-6">
                              <button 
                                onClick={() => downloadImage(img.imageUrl, img.angle)}
                                className="w-full bg-white text-slate-900 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-sm sm:text-base font-bold flex items-center justify-center gap-2 hover:bg-indigo-50 transition-all"
                              >
                                <Download className="w-4 h-4" />
                                Download Image
                              </button>
                              
                              {videoUrls[i] ? (
                                <a 
                                  href={videoUrls[i]}
                                  download={`picalabs-video-${img.angle.toLowerCase().replace(/\s+/g, '-')}.mp4`}
                                  className="w-full bg-emerald-500 text-white py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-sm sm:text-base font-bold flex items-center justify-center gap-2 hover:bg-emerald-600 transition-all"
                                >
                                  <Download className="w-4 h-4" />
                                  Download Video
                                </a>
                              ) : (
                                <button 
                                  onClick={() => handleCreateVideo(i, img.imageUrl, img.angle)}
                                  disabled={generatingVideoId !== null}
                                  className={`
                                    w-full py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-all
                                    ${generatingVideoId === i 
                                      ? 'bg-indigo-400 text-white cursor-wait' 
                                      : 'bg-indigo-600 text-white hover:bg-indigo-700'}
                                  `}
                                >
                                  {generatingVideoId === i ? (
                                    <>
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                      Creating Video...
                                    </>
                                  ) : (
                                    <>
                                      <Video className="w-4 h-4" />
                                      Create Video
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                          
                          {videoUrls[i] && (
                            <div className="absolute inset-0 z-20 bg-slate-900">
                              <video 
                                src={videoUrls[i]} 
                                className="w-full h-full object-contain"
                                controls
                                autoPlay
                                loop
                              />
                              <button 
                                onClick={() => setVideoUrls(prev => {
                                  const next = { ...prev };
                                  delete next[i];
                                  return next;
                                })}
                                className="absolute top-4 right-4 bg-white/20 hover:bg-white/40 backdrop-blur-md p-2 rounded-full text-white transition-all"
                              >
                                <RefreshCw className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                          <div className="absolute top-3 left-3 sm:top-4 sm:left-4 bg-white/90 backdrop-blur-md px-2 sm:px-3 py-0.5 sm:py-1 rounded-full text-[8px] sm:text-[10px] font-black uppercase tracking-widest text-indigo-600 shadow-sm">
                            {img.angle}
                          </div>
                        </motion.div>
                      ))
                    ) : (
                      <div className="col-span-full aspect-[2/1] bg-white rounded-2xl sm:rounded-[2rem] border border-slate-200 border-dashed flex flex-col items-center justify-center text-slate-400 p-8 sm:p-12 text-center">
                        <div className="flex items-center gap-4 mb-3 sm:mb-4 opacity-20">
                          <LayoutGrid className="w-10 h-10 sm:w-12 h-12" />
                          <Video className="w-10 h-10 sm:w-12 h-12" />
                        </div>
                        <p className="text-sm sm:text-base font-medium">Configure your product details and click generate to see 4 professional angles and <b>cinematic videos</b> of your product.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Advanced Controls */}
          <div className="lg:col-span-5 space-y-6 order-2">
            <div className="bg-white rounded-2xl sm:rounded-[2rem] border border-slate-200 p-6 sm:p-8 shadow-xl shadow-slate-200/50">
              <div className="flex items-center gap-3 mb-6 sm:mb-8">
                <div className="bg-indigo-600 p-2 rounded-lg sm:rounded-xl">
                  <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                </div>
                <h2 className="text-lg sm:text-xl font-black tracking-tight">Studio Controls</h2>
              </div>

              <div className="space-y-6 sm:space-y-8">
                {/* Section 1: Product Context */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-indigo-600 mb-1 sm:mb-2">
                    <Box className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span className="text-[10px] font-black uppercase tracking-widest">1. Product Context</span>
                  </div>
                  
                  <div className="grid grid-cols-1 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase ml-1">Category</label>
                      <div className="relative">
                        <select 
                          value={options.category}
                          onChange={(e) => updateOption('category', e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-sm font-bold appearance-none focus:ring-2 focus:ring-indigo-500 outline-none"
                        >
                          <option value="clothing">Clothing & Apparel</option>
                          <option value="electronics">Electronics & Tech</option>
                          <option value="cosmetics">Cosmetics & Beauty</option>
                          <option value="furniture">Furniture & Home</option>
                          <option value="jewelry">Jewelry & Accessories</option>
                          <option value="footwear">Footwear</option>
                        </select>
                        <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase ml-1">Audience</label>
                        <select 
                          value={options.targetAudience}
                          onChange={(e) => updateOption('targetAudience', e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-sm font-bold focus:ring-2 focus:ring-indigo-500 outline-none"
                        >
                          <option value="luxury">Luxury</option>
                          <option value="budget">Budget</option>
                          <option value="men">Men</option>
                          <option value="women">Women</option>
                          <option value="kids">Kids</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase ml-1">Use Case</label>
                        <select 
                          value={options.useCase}
                          onChange={(e) => updateOption('useCase', e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-sm font-bold focus:ring-2 focus:ring-indigo-500 outline-none"
                        >
                          <option value="daily wear">Daily Wear</option>
                          <option value="office">Office</option>
                          <option value="gym">Gym/Sport</option>
                          <option value="festive">Festive</option>
                          <option value="premium gifting">Premium Gifting</option>
                        </select>
                      </div>
                    </div>

                    {options.category === 'clothing' && (
                      <motion.div 
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        className="grid grid-cols-3 gap-2 sm:gap-3 pt-1 sm:pt-2"
                      >
                        <div className="space-y-1">
                          <label className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase">Fit</label>
                          <select value={options.fitType} onChange={(e) => updateOption('fitType', e.target.value)} className="w-full bg-indigo-50/50 border border-indigo-100 rounded-lg px-1.5 sm:px-2 py-1.5 sm:py-2 text-[10px] sm:text-[11px] font-bold outline-none">
                            <option value="oversized">Oversized</option>
                            <option value="slim fit">Slim Fit</option>
                            <option value="regular">Regular</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase">Season</label>
                          <select value={options.season} onChange={(e) => updateOption('season', e.target.value)} className="w-full bg-indigo-50/50 border border-indigo-100 rounded-lg px-1.5 sm:px-2 py-1.5 sm:py-2 text-[10px] sm:text-[11px] font-bold outline-none">
                            <option value="summer">Summer</option>
                            <option value="winter">Winter</option>
                            <option value="autumn">Autumn</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase">Gender</label>
                          <select value={options.genderAge} onChange={(e) => updateOption('genderAge', e.target.value)} className="w-full bg-indigo-50/50 border border-indigo-100 rounded-lg px-1.5 sm:px-2 py-1.5 sm:py-2 text-[10px] sm:text-[11px] font-bold outline-none">
                            <option value="adult men">Men</option>
                            <option value="adult women">Women</option>
                            <option value="kids">Kids</option>
                          </select>
                        </div>
                      </motion.div>
                    )}
                  </div>
                </div>

                {/* Section 2: Visual Style */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-indigo-600 mb-1 sm:mb-2">
                    <Palette className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span className="text-[10px] font-black uppercase tracking-widest">2. Visual Style</span>
                  </div>

                  <div className="space-y-3 sm:space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase ml-1">Background</label>
                      <select 
                        value={options.background}
                        onChange={(e) => updateOption('background', e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-sm font-bold focus:ring-2 focus:ring-indigo-500 outline-none"
                      >
                        <option value="plain white">Plain White</option>
                        <option value="studio backdrop">Studio Backdrop</option>
                        <option value="luxury marble">Luxury Marble</option>
                        <option value="modern concrete">Modern Concrete</option>
                        <option value="natural wood">Natural Wood</option>
                        <option value="custom">Custom Prompt...</option>
                      </select>
                      {options.background === 'custom' && (
                        <input 
                          type="text"
                          placeholder="Describe your background..."
                          value={options.customBackground}
                          onChange={(e) => updateOption('customBackground', e.target.value)}
                          className="w-full mt-2 bg-slate-50 border border-slate-200 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none"
                        />
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase ml-1">Lighting</label>
                        <select value={options.lighting} onChange={(e) => updateOption('lighting', e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-sm font-bold outline-none">
                          <option value="soft natural light">Natural Light</option>
                          <option value="studio lighting">Studio Lighting</option>
                          <option value="dramatic shadows">Dramatic Shadows</option>
                          <option value="bright ecommerce">Bright Ecommerce</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase ml-1">Mood</label>
                        <select value={options.mood} onChange={(e) => updateOption('mood', e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-sm font-bold outline-none">
                          <option value="minimal">Minimal</option>
                          <option value="luxury">Luxury</option>
                          <option value="aesthetic instagram">Aesthetic</option>
                          <option value="bold & colorful">Bold</option>
                          <option value="high fashion">High Fashion</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 3: Model & Scene */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-indigo-600 mb-1 sm:mb-2">
                    <User className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span className="text-[10px] font-black uppercase tracking-widest">3. Model & Scene</span>
                  </div>

                  <div className="space-y-3 sm:space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase ml-1">Model Preference</label>
                      <select 
                        value={options.modelPreference}
                        onChange={(e) => updateOption('modelPreference', e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-sm font-bold outline-none"
                      >
                        <option value="no-model">No Model (Product Only)</option>
                        <option value="male">Male Model</option>
                        <option value="female">Female Model</option>
                      </select>
                    </div>

                    {options.modelPreference !== 'no-model' && (
                      <motion.div 
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="grid grid-cols-2 gap-2 sm:gap-3 p-3 sm:p-4 bg-slate-50 rounded-xl sm:rounded-2xl border border-slate-100"
                      >
                        <div className="space-y-1">
                          <label className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase">Ethnicity</label>
                          <select value={options.ethnicity} onChange={(e) => updateOption('ethnicity', e.target.value)} className="w-full bg-white border border-slate-200 rounded-lg px-1.5 sm:px-2 py-1.5 sm:py-2 text-[10px] sm:text-[11px] font-bold outline-none">
                            <option value="Any">Any</option>
                            <option value="Indian">Indian</option>
                            <option value="Caucasian">Caucasian</option>
                            <option value="Asian">Asian</option>
                            <option value="Black">Black</option>
                            <option value="Hispanic">Hispanic</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase">Skin Tone</label>
                          <select value={options.skinTone} onChange={(e) => updateOption('skinTone', e.target.value)} className="w-full bg-white border border-slate-200 rounded-lg px-1.5 sm:px-2 py-1.5 sm:py-2 text-[10px] sm:text-[11px] font-bold outline-none">
                            <option value="Natural">Natural</option>
                            <option value="White">White</option>
                            <option value="Black">Black</option>
                            <option value="Brown">Brown</option>
                            <option value="Fair">Fair</option>
                            <option value="Tan">Tan</option>
                          </select>
                        </div>
                        <div className="col-span-2 space-y-1">
                          <label className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase">Pose</label>
                          <select value={options.poseType} onChange={(e) => updateOption('poseType', e.target.value)} className="w-full bg-white border border-slate-200 rounded-lg px-1.5 sm:px-2 py-1.5 sm:py-2 text-[10px] sm:text-[11px] font-bold outline-none">
                            <option value="standing">Standing</option>
                            <option value="walking">Walking</option>
                            <option value="sitting">Sitting</option>
                          </select>
                        </div>
                      </motion.div>
                    )}

                    <div className="space-y-1.5">
                      <label className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase ml-1">Composition</label>
                      <select value={options.composition} onChange={(e) => updateOption('composition', e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-sm font-bold outline-none">
                        <option value="close-up">Close-up</option>
                        <option value="full body">Full Body</option>
                        <option value="flat lay">Flat Lay</option>
                        <option value="45-degree angle">45-degree Angle</option>
                        <option value="on mannequin">On Mannequin</option>
                      </select>
                    </div>
                </div>

                <button
                  disabled={!originalImage || isGenerating}
                  onClick={handleGenerate}
                  className={`
                    w-full mt-6 sm:mt-10 py-4 sm:py-5 rounded-xl sm:rounded-2xl font-black text-lg sm:text-xl flex items-center justify-center gap-3 transition-all shadow-2xl
                    ${!originalImage || isGenerating 
                      ? 'bg-slate-100 text-slate-400 cursor-not-allowed shadow-none' 
                      : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-500/30 hover:-translate-y-1 active:translate-y-0'}
                  `}
                >
                  {isGenerating ? (
                    <>
                      <RefreshCw className="w-5 h-5 sm:w-6 sm:h-6 animate-spin" />
                      {activeTab === 'photo' ? 'Crafting 4 Angles...' : 'Rendering Video...'}
                    </>
                  ) : (
                    <>
                      {activeTab === 'photo' ? 'Generate Photos' : 'Generate Video'}
                      <ArrowRight className="w-5 h-5 sm:w-6 sm:h-6" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

            <div className="bg-slate-900 rounded-2xl sm:rounded-[2rem] p-6 sm:p-8 text-white relative overflow-hidden group">
              <div className="relative z-10">
                <div className="flex items-center gap-2 mb-3 sm:mb-4">
                  <div className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-emerald-400 rounded-full animate-pulse" />
                  <span className="text-[8px] sm:text-[10px] font-black uppercase tracking-widest text-slate-400">AI Enhancement Active</span>
                </div>
                <h4 className="text-base sm:text-lg font-bold mb-2">Smart Prompting</h4>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Our system automatically injects ecommerce best practices and lighting realism into every generation based on your selections.
                </p>
              </div>
              <Box className="absolute -bottom-6 -right-6 w-24 h-24 sm:w-32 sm:h-32 text-slate-800 opacity-50 group-hover:rotate-12 transition-transform duration-500" />
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-12 sm:py-16 mt-12 sm:mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="flex items-center justify-center gap-2 mb-4 sm:mb-6">
            <div className="bg-slate-900 p-1.5 rounded-lg">
              <Camera className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
            </div>
            <span className="font-black tracking-tight text-slate-900 text-sm sm:text-base">PicaLabs.ai</span>
          </div>
          <p className="text-slate-400 text-xs sm:text-sm max-w-md mx-auto leading-relaxed px-4">
            The world's most advanced AI studio for ecommerce brands. <br />
            Transforming product photography one pixel at a time.
          </p>
          <div className="mt-6 sm:mt-8 pt-6 sm:pt-8 border-t border-slate-100 text-[8px] sm:text-[10px] font-bold text-slate-300 uppercase tracking-[0.3em]">
            &copy; {new Date().getFullYear()} PicaLabs.ai &bull; Built with Gemini 2.5
          </div>
        </div>
      </footer>
    </div>
  );
}
