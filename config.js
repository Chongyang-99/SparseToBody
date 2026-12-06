// SParseToBody Project Homepage Deployment Config
// Override any URL at runtime via query params: ?dataBase=...&ws=...&useCdn=1
window.SPARSETOBODY_CONFIG = {
  // Public Hugging Face Dataset hosting compressed 3D playback geometry (*.bin.gz, ZERO ONNX weights)
  demoDataBase: "https://huggingface.co/datasets/Arson09/sparsetobody-web-assets/resolve/main/demos",
  studioDataBase: "https://huggingface.co/datasets/Arson09/sparsetobody-web-assets/resolve/main/studio",

  // Public Hugging Face CPU Docker Space serving live 50 Hz Sparse5 WBC (pulls private ONNX via Space Secret)
  liveWsUrl: "wss://arson09-sparsetobody-live-wbc.hf.space/ws",
};
