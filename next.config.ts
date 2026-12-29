export default {
  distDir: process.env.COMBOARD_LOCAL_SHARED === '1' ? '.next-shared' : '.next',
  devIndicators: false,
  logging: { incomingRequests: false },
}
