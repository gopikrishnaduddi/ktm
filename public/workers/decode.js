// Decodes film frames off the main thread and hands back ImageBitmaps.
self.onmessage = async (e) => {
  const { id, blob } = e.data;
  try {
    const bmp = await createImageBitmap(blob);
    self.postMessage({ id, bmp }, [bmp]);
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
