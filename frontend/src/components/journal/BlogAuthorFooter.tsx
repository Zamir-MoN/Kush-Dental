import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CheckCircle2 } from 'lucide-react';

export const DEFAULT_AUTHOR_AVATAR =
  '/images/doctor-amit-kumar.webp';
export const DEFAULT_AUTHOR_NAME = 'Doctor';
export const DEFAULT_AUTHOR_ROLE = 'Clinic';

export interface BlogAuthorFooterProps {
  post: {
    slug: string;
    author?: string;
    authorRole?: string;
    authorAvatar?: string;
    isVerified?: boolean;
    [key: string]: any;
  };
  className?: string;
  showVerified?: boolean;
  buttonText?: string;
}

export const BlogAuthorFooter: React.FC<BlogAuthorFooterProps> = ({
  post,
  className = '',
  showVerified,
  buttonText = 'Read Study',
}) => {
  const authorName =
    post.author && post.author.trim() ? post.author.trim() : DEFAULT_AUTHOR_NAME;
  const authorRole =
    post.authorRole && post.authorRole.trim() ? post.authorRole.trim() : DEFAULT_AUTHOR_ROLE;

  const [avatarSrc, setAvatarSrc] = useState<string>(
    post.authorAvatar?.trim() || DEFAULT_AUTHOR_AVATAR
  );

  useEffect(() => {
    setAvatarSrc(post.authorAvatar?.trim() || DEFAULT_AUTHOR_AVATAR);
  }, [post.authorAvatar]);

  const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    if (avatarSrc !== DEFAULT_AUTHOR_AVATAR) {
      setAvatarSrc(DEFAULT_AUTHOR_AVATAR);
    } else {
      // Prevent recursion if default avatar also fails
      e.currentTarget.style.display = 'none';
    }
  };

  const isVerified = showVerified ?? (post.isVerified !== false);

  return (
    <div
      data-testid="blog-author-footer"
      className={`pt-3 mt-auto border-t border-[#E8E2D5] flex items-center justify-between gap-3 ${className}`}
    >
      {/* Author Profile on Left */}
      <div className="flex items-center gap-2.5 min-w-0" data-testid="blog-author-profile">
        <img
          src={avatarSrc}
          alt=""
          onError={handleImageError}
          data-testid="blog-author-avatar"
          className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover object-top border border-[#DCA51B]/40 shadow-sm shrink-0"
          loading="lazy"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <p
              data-testid="blog-author-name"
              className="font-serif font-bold text-xs sm:text-sm text-[#141518] truncate"
            >
              {authorName}
            </p>
            {isVerified && (
              <CheckCircle2
                data-testid="blog-author-verified"
                className="w-3.5 h-3.5 text-[#DCA51B] shrink-0"
                aria-label="Verified Doctor"
              />
            )}
          </div>
          <p
            data-testid="blog-author-role"
            className="font-sans text-[11px] text-zinc-500 truncate"
          >
            {authorRole}
          </p>
        </div>
      </div>

      {/* Action Button on Right */}
      <Link
        to={`/blog/${post.slug}`}
        data-testid="blog-read-study-link"
        className="inline-flex items-center justify-center gap-1.5 bg-[#141518] hover:bg-[#DCA51B] text-white hover:text-[#141518] font-bold text-xs uppercase tracking-wider px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl transition-all duration-300 shadow-sm group-hover:shadow-md cursor-pointer font-sans whitespace-nowrap shrink-0"
      >
        <span>{buttonText}</span>
        <ArrowUpRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
      </Link>
    </div>
  );
};
