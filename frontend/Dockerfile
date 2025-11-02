# Use Node 18 Alpine for smaller image size
FROM node:18-alpine

# Set working directory
WORKDIR /app

# Copy package files first for better caching
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy application code
COPY . .


# Expose port
EXPOSE 5173

# Run Vite dev server
CMD ["npm", "run", "dev"]

# Start the development server
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]