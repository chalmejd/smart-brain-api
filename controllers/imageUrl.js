const CLARIFAI_URL = 'https://api.clarifai.com/v2/models/face-detection/outputs';

// Asks Clarifai to find the faces in a picture. The access token stays here on
// the server (CLARIFAI_PAT), so it never reaches the browser.
const handleImageUrl = (req, res, pat, fetchFn = fetch) => {
    const { imageUrl } = req.body;
    if (!imageUrl || typeof imageUrl !== 'string') {
        return res.status(400).json('No image URL given')
    }
    if (!pat) {
        console.error('CLARIFAI_PAT is not set, so face detection is off');
        return res.status(500).json('Face detection is not set up')
    }
    fetchFn(CLARIFAI_URL, {
        method: 'POST',
        headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
            'Authorization': 'Key ' + pat
        },
        body: JSON.stringify({
            user_app_id: { user_id: 'chalmejd', app_id: 'face-detection' },
            inputs: [{ data: { image: { url: imageUrl } } }]
        }),
        signal: AbortSignal.timeout(30000)
    })
    .then(response => {
        if (!response.ok) {
            throw new Error('Clarifai answered with status ' + response.status)
        }
        return response.json()
    })
    .then(data => {
        // 10000 is Clarifai's "Ok"; other codes can come with a 2xx answer
        if (data.status && data.status.code !== 10000) {
            throw new Error('Clarifai answered with code ' + data.status.code)
        }
        res.json(data)
    })
    .catch(err => {
        console.error(err.message);
        res.status(400).json('Unable to detect faces')
    })
}

export default handleImageUrl;
