-- CreateTable
CREATE TABLE "HotelStaff" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HotelStaff_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HotelStaff_userId_idx" ON "HotelStaff"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "HotelStaff_listingId_userId_key" ON "HotelStaff"("listingId", "userId");

-- AddForeignKey
ALTER TABLE "HotelStaff" ADD CONSTRAINT "HotelStaff_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HotelStaff" ADD CONSTRAINT "HotelStaff_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
